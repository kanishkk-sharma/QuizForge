import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errMsg } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Alert, ConfirmDialog, PageLoader } from '../components/ui';
import { Brand } from '../components/Layout';

const pad = (n) => String(n).padStart(2, '0');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Back-off between submit retries. A request is only retried when it never got a proper answer from the server
// (network failure, 5xx, 429); the submit endpoint is idempotent, so retrying after a lost response is safe.
const RETRY_DELAYS = [1000, 2000, 4000, 8000];
const isRetryable = (e) => !e.response || e.response.status >= 500 || e.response.status === 429;

export default function QuizTake() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    api.get(`/quizzes/${id}`).then((r) => setMeta(r.data)).catch((e) => setError(errMsg(e)));
  }, [id]);

  const start = async () => {
    setStarting(true);
    try {
      const { data } = await api.post('/attempts/start', { quizId: id });
      setSession(data);
    } catch (e) {
      toast.error(errMsg(e));
      setStarting(false);
    }
  };

  const exhausted = meta && meta.maxAttempts > 0 && meta.myTries >= meta.maxAttempts && !meta.myOpen;

  if (session) return <Runner session={session} onDone={(attemptId) => navigate(`/results/${attemptId}`, { replace: true })} />;

  return (
    <div className="container" style={{ maxWidth: 640 }}>
      <Link to="/" className="hint">Back to quizzes</Link>
      {error ? (
        <div style={{ marginTop: '1rem' }}><Alert>{error}</Alert></div>
      ) : !meta ? (
        <PageLoader label="Loading quiz" />
      ) : (
        <div className="card" style={{ marginTop: '1rem' }}>
          <span className="tag">{meta.category}</span>
          <h1 style={{ marginTop: '.5rem' }}>{meta.title}</h1>
          <p className="muted">{meta.description}</p>
          <div className="meta" style={{ margin: '1rem 0' }}>
            <span>{meta.questionCount} questions</span>
            <span>{meta.timeLimit} minute limit</span>
            <span>{meta.totalPoints} points</span>
          </div>
          <Alert type="info">
            The timer starts as soon as you begin and keeps running if you leave the page.
            Your answers are saved as you go, and when time runs out they are submitted automatically.
            {meta.myOpen && ' You have a quiz in progress, so Begin will take you back to it.'}
          </Alert>
          {meta.maxAttempts > 0 && (
            <p className="hint" style={{ margin: '.75rem 0' }}>
              {exhausted
                ? `You have used all ${meta.maxAttempts} ${meta.maxAttempts === 1 ? 'attempt' : 'attempts'} for this quiz.`
                : `Attempts used: ${meta.myTries} of ${meta.maxAttempts}.`}
            </p>
          )}
          <button className="btn btn-primary" onClick={start} disabled={starting || exhausted}>
            {starting ? 'Starting…' : meta.myOpen ? 'Resume quiz' : 'Begin quiz'}
          </button>
        </div>
      )}
    </div>
  );
}

function Runner({ session, onDone }) {
  const { attemptId, startedAt, endsAt, serverTime, quiz, draft, draftAt } = session;
  const storeKey = `quizforge-draft-${attemptId}`;
  const questions = quiz.questions;
  // Server time is the authority; the offset removes any clock difference on this device.
  const offset = useRef(serverTime - Date.now());
  const nowMs = () => Date.now() + offset.current;
  const endMs = new Date(endsAt).getTime();
  const totalMs = endMs - new Date(startedAt).getTime();

  // Answers come from two copies: the one autosaved on the server (survives closing the tab or switching device) and
  // the one in this browser (can be newer if the last few saves never reached the server). The newer copy wins.
  const [answers, setAnswers] = useState(() => {
    const server = { at: draftAt ? new Date(draftAt).getTime() : 0, answers: draft || {} };
    let local = { at: 0, answers: {} };
    try {
      const parsed = JSON.parse(localStorage.getItem(storeKey));
      if (parsed && parsed.answers) local = parsed;
    } catch { /* nothing stored */ }
    return local.at > server.at ? local.answers : server.answers;
  });
  const [index, setIndex] = useState(0);
  const [remaining, setRemaining] = useState(() => endMs - nowMs());
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitNote, setSubmitNote] = useState('');
  const [error, setError] = useState('');
  const [autoRetry, setAutoRetry] = useState(false);
  const [saveState, setSaveState] = useState('saved'); // saved | saving | error
  const answersRef = useRef(answers);
  const submittedRef = useRef(false);
  const aliveRef = useRef(true);
  const onDoneRef = useRef(onDone);
  const dirty = useRef(false);
  const saving = useRef(false);
  const saveTimer = useRef(null);
  answersRef.current = answers;
  onDoneRef.current = onDone;

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; clearTimeout(saveTimer.current); };
  }, []);

  useEffect(() => {
    try { localStorage.setItem(storeKey, JSON.stringify({ at: nowMs(), answers })); } catch { /* storage unavailable */ }
  }, [answers, storeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const t = setInterval(() => setRemaining(endMs - nowMs()), 250);
    return () => clearInterval(t);
  }, [endMs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Autosave: one request at a time, always sending the latest answers. If the network is down the answers stay
  // in this browser and the save is retried until it goes through.
  const flush = useCallback(async () => {
    if (saving.current || !dirty.current || submittedRef.current || !aliveRef.current) return;
    saving.current = true;
    dirty.current = false;
    setSaveState('saving');
    const payload = Object.entries(answersRef.current).map(([questionId, selected]) => ({ questionId, selected }));
    let ok = false;
    let retry = false;
    try {
      await api.put(`/attempts/${attemptId}/draft`, { answers: payload });
      ok = true;
    } catch (e) {
      retry = isRetryable(e);
      dirty.current = retry; // a 4xx (attempt already closed) will not get better by retrying
    }
    saving.current = false;
    if (!aliveRef.current || submittedRef.current) return;
    setSaveState(ok ? (dirty.current ? 'saving' : 'saved') : 'error');
    if (ok && dirty.current) flush();
    else if (retry) saveTimer.current = setTimeout(flush, 5000);
  }, [attemptId]);

  const changeAnswers = (fn) => {
    setAnswers(fn);
    dirty.current = true;
    setSaveState('saving');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 600);
  };

  const submit = useCallback(async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    clearTimeout(saveTimer.current);
    setSubmitting(true);
    setConfirming(false);
    setError('');
    setAutoRetry(false);
    setSubmitNote('');
    const payload = questions.map((q) => ({ questionId: q._id, selected: answersRef.current[q._id] ?? null }));
    let lastErr;
    for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
      try {
        const { data } = await api.post(`/attempts/${attemptId}/submit`, { answers: payload });
        try { localStorage.removeItem(storeKey); } catch { /* ignore */ }
        if (aliveRef.current) onDoneRef.current(data._id);
        return;
      } catch (e) {
        lastErr = e;
        if (!isRetryable(e) || attempt === RETRY_DELAYS.length || !aliveRef.current) break;
        setSubmitNote('Connection problem. Retrying');
        await wait(RETRY_DELAYS[attempt]);
      }
    }
    if (!aliveRef.current) return;
    submittedRef.current = false;
    setSubmitting(false);
    setSubmitNote('');
    if (isRetryable(lastErr)) {
      setAutoRetry(true);
      setError('We could not reach the server. Your answers are saved on this device and on our server as of your last autosave, and will be graded automatically if time runs out. Submit again once you are back online.');
    } else {
      setError(errMsg(lastErr));
    }
  }, [attemptId, questions, storeKey]);

  // Auto-submit when the countdown reaches zero. If that fails, keep trying: when the connection returns, and every
  // 10 seconds. (After a grace period the server grades the last autosave on its own, so nothing is lost either way.)
  const expired = remaining <= 0;
  useEffect(() => { if (expired) submit(); }, [expired, submit]);
  useEffect(() => {
    if (!expired || !autoRetry || submitting) return undefined;
    const t = setTimeout(submit, 10000);
    return () => clearTimeout(t);
  }, [expired, autoRetry, submitting, submit]);
  useEffect(() => {
    const online = () => {
      flush();
      if (expired) submit();
    };
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [expired, flush, submit]);

  useEffect(() => {
    const warn = (e) => { if (!submittedRef.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const secs = Math.max(0, Math.ceil(remaining / 1000));
  const low = secs <= 60;
  const q = questions[index];
  const answeredCount = questions.filter((x) => answers[x._id] !== undefined).length;
  const unanswered = questions.length - answeredCount;

  return (
    <>
      <div className={`timerbar ${low ? 'low' : ''}`}>
        <div className="timerbar-inner">
          <Brand />
          <span className="timer-title">{quiz.title}</span>
          <span className="timer-digits" role="timer" aria-label="Time remaining">{pad(Math.floor(secs / 60))}:{pad(secs % 60)}</span>
        </div>
        <div className="timer-track"><div className="timer-fill" style={{ width: `${Math.min(100, (Math.max(0, remaining) / totalMs) * 100)}%` }} /></div>
      </div>
      <span className="sr-only" aria-live="assertive">{secs === 60 ? 'One minute remaining' : ''}</span>

      <div className="container">
        <Alert>{error}</Alert>
        {submitting && !error ? (
          <PageLoader label={submitNote || (expired ? 'Time is up. Submitting your answers' : 'Submitting your answers')} />
        ) : (
          <div className="run-grid">
            <section className="card" aria-live="polite">
              <div className="row between">
                <span className="muted">Question {index + 1} of {questions.length}</span>
                <span className="muted">{q.points} {q.points === 1 ? 'point' : 'points'}</span>
              </div>
              <h2 className="q-text">{q.text}</h2>
              <div className="options" role="radiogroup" aria-label="Answer options">
                {q.options.map((opt, i) => (
                  <label key={i} className={`option ${answers[q._id] === i ? 'selected' : ''}`}>
                    <input type="radio" name={`q-${q._id}`} checked={answers[q._id] === i} onChange={() => changeAnswers((a) => ({ ...a, [q._id]: i }))} />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
              <div className="row between" style={{ marginTop: '1.25rem' }}>
                <button className="btn btn-ghost" onClick={() => setIndex((i) => i - 1)} disabled={index === 0}>Previous</button>
                {answers[q._id] !== undefined && (
                  <button className="link-btn" onClick={() => changeAnswers((a) => { const n = { ...a }; delete n[q._id]; return n; })}>Clear answer</button>
                )}
                {index < questions.length - 1 ? (
                  <button className="btn btn-primary" onClick={() => setIndex((i) => i + 1)}>Next</button>
                ) : (
                  <button className="btn btn-primary" onClick={() => setConfirming(true)}>Finish quiz</button>
                )}
              </div>
            </section>

            <aside className="card">
              <h3>Progress</h3>
              <div className="progress" aria-hidden="true"><div style={{ width: `${(answeredCount / questions.length) * 100}%` }} /></div>
              <p className="hint" style={{ marginTop: '.4rem' }}>{answeredCount} of {questions.length} answered</p>
              <p className="hint" role="status" style={{ marginTop: '.25rem' }}>
                {saveState === 'saving' && 'Saving…'}
                {saveState === 'saved' && 'All answers saved'}
                {saveState === 'error' && 'Offline: answers are kept on this device and will sync when you reconnect.'}
              </p>
              <div className="qnav">
                {questions.map((x, i) => (
                  <button
                    key={x._id}
                    className={`qdot ${i === index ? 'current' : answers[x._id] !== undefined ? 'answered' : ''}`}
                    onClick={() => setIndex(i)}
                    aria-label={`Question ${i + 1}${answers[x._id] !== undefined ? ', answered' : ', not answered'}`}
                    aria-current={i === index}
                  >{i + 1}</button>
                ))}
              </div>
              <button className="btn btn-primary btn-block" onClick={() => setConfirming(true)}>Submit quiz</button>
            </aside>
          </div>
        )}
      </div>

      {confirming && (
        <ConfirmDialog
          title="Submit your answers?"
          message={unanswered ? `You have ${unanswered} unanswered ${unanswered === 1 ? 'question' : 'questions'}. You cannot change answers after submitting.` : 'You cannot change your answers after submitting.'}
          confirmLabel="Submit quiz"
          onConfirm={submit}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
