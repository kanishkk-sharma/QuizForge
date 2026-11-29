import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errMsg } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Alert, PageLoader } from '../components/ui';
import { fmtDate, fmtDuration, scoreTone } from '../utils';

const TONE_COLOR = { good: '#1b8a4b', mid: '#0e7c86', bad: '#c23b3b' };

function Ring({ pct }) {
  const r = 56;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" role="img" aria-label={`Score ${pct} percent`}>
      <svg width="132" height="132" viewBox="0 0 132 132">
        <circle cx="66" cy="66" r={r} fill="none" stroke="#dce1e8" strokeWidth="12" />
        <circle cx="66" cy="66" r={r} fill="none" stroke={TONE_COLOR[scoreTone(pct)]} strokeWidth="12" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * pct) / 100} />
      </svg>
      <div className="ring-label"><span>{Math.round(pct)}%</span><small>score</small></div>
    </div>
  );
}

export default function Result() {
  const { id } = useParams();
  const { user } = useAuth();
  const [a, setA] = useState(null);
  const [error, setError] = useState('');
  const [onlyWrong, setOnlyWrong] = useState(false);

  useEffect(() => {
    api.get(`/attempts/${id}`).then((r) => setA(r.data)).catch((e) => setError(errMsg(e)));
  }, [id]);

  if (error) return <Alert>{error}</Alert>;
  if (!a) return <PageLoader label="Loading results" />;

  const unanswered = a.answers.filter((x) => x.selected === null).length;
  const incorrect = a.totalQuestions - a.correctCount - unanswered;
  const list = a.answers.map((x, i) => ({ ...x, n: i + 1 })).filter((x) => !onlyWrong || !x.isCorrect);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{a.quizTitle}</h1>
          <p className="muted">
            {user.role === 'admin' && a.user?.name ? `${a.user.name} · ` : ''}Submitted {fmtDate(a.submittedAt)}
          </p>
        </div>
        {user.role === 'user' && (
          <div className="row">
            <Link className="btn btn-ghost" to="/attempts">All results</Link>
            <Link className="btn btn-primary" to={`/quiz/${a.quiz}`}>Try again</Link>
          </div>
        )}
      </div>

      {a.autoSubmitted && <Alert type="info">Time ran out, so your answers were submitted automatically.</Alert>}

      <section className="card summary">
        <Ring pct={a.percentage} />
        <div className="stats">
          <div className="stat"><b>{a.score}/{a.totalPoints}</b><span>Points</span></div>
          <div className="stat"><b className="tone-good">{a.correctCount}</b><span>Correct</span></div>
          <div className="stat"><b className="tone-bad">{incorrect}</b><span>Incorrect</span></div>
          <div className="stat"><b>{unanswered}</b><span>Unanswered</span></div>
          <div className="stat"><b>{fmtDuration(a.timeTaken)}</b><span>Time taken</span></div>
        </div>
      </section>

      <div className="row between" style={{ marginTop: '1.75rem' }}>
        <h2 style={{ margin: 0 }}>Answer review</h2>
        <label className="row" style={{ gap: '.4rem' }}>
          <input type="checkbox" checked={onlyWrong} onChange={(e) => setOnlyWrong(e.target.checked)} />
          Show only missed questions
        </label>
      </div>

      <div className="review">
        {list.length === 0 && <div className="empty"><h3>Perfect score</h3><p className="muted">You answered every question correctly.</p></div>}
        {list.map((x) => (
          <article key={x.questionId} className={`card review-card ${x.isCorrect ? 'ok' : 'no'}`}>
            <div className="row between">
              <span className="muted">Question {x.n}</span>
              <span className={x.isCorrect ? 'tone-good' : 'tone-bad'} style={{ fontWeight: 600 }}>
                {x.isCorrect ? `Correct, +${x.points}` : x.selected === null ? 'Not answered' : 'Incorrect'}
              </span>
            </div>
            <h3 style={{ margin: '.35rem 0 .5rem' }}>{x.text}</h3>
            {x.options.map((opt, i) => {
              const right = i === x.correctIndex;
              const wrong = i === x.selected && !right;
              return (
                <div key={i} className={`rev-opt ${right ? 'right' : wrong ? 'wrong' : ''}`}>
                  <span>{opt}</span>
                  {right && <em className="tone-good">{x.selected === i ? 'Your answer · correct' : 'Correct answer'}</em>}
                  {wrong && <em className="tone-bad">Your answer</em>}
                </div>
              );
            })}
            {x.explanation && <div className="explain">{x.explanation}</div>}
          </article>
        ))}
      </div>
    </>
  );
}
