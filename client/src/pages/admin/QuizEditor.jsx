import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errMsg } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Alert, PageLoader } from '../../components/ui';

let keySeed = 0;
const newQuestion = () => ({ key: `n${++keySeed}`, text: '', options: ['', '', '', ''], correctIndex: 0, explanation: '', points: 1 });

const validate = (f) => {
  const e = { q: {} };
  if (f.title.trim().length < 3) e.title = 'Title must be at least 3 characters.';
  const t = Number(f.timeLimit);
  if (!Number.isInteger(t) || t < 1 || t > 180) e.timeLimit = 'Enter a whole number between 1 and 180.';
  const m = Number(f.maxAttempts);
  if (!Number.isInteger(m) || m < 0 || m > 100) e.maxAttempts = 'Enter a whole number from 0 to 100 (0 means unlimited).';
  if (!f.category.trim()) e.category = 'Enter a category.';
  f.questions.forEach((q, i) => {
    const filled = q.options.filter((o) => o.trim());
    if (!q.text.trim()) e.q[i] = 'Enter the question text.';
    else if (q.options.some((o) => !o.trim())) e.q[i] = 'Fill in every option, or remove the empty ones.';
    else if (filled.length < 2) e.q[i] = 'Add at least two options.';
    else if (q.correctIndex === null || q.correctIndex === undefined) e.q[i] = 'Select the correct answer.';
    else if (!(Number(q.points) >= 1 && Number(q.points) <= 100)) e.q[i] = 'Points must be between 1 and 100.';
  });
  if (f.isPublished && f.questions.length === 0) e.publish = 'Add at least one question before publishing.';
  const bad = Object.keys(e.q).length > 0 || e.title || e.timeLimit || e.maxAttempts || e.category || e.publish;
  return bad ? e : null;
};

export default function QuizEditor() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ title: '', description: '', category: 'General', timeLimit: 10, maxAttempts: 0, isPublished: false, questions: [newQuestion()] });
  const [loading, setLoading] = useState(editing);
  const [errors, setErrors] = useState(null);
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) return;
    api.get(`/quizzes/${id}`)
      .then(({ data }) => setForm({
        title: data.title, description: data.description || '', category: data.category, timeLimit: data.timeLimit, maxAttempts: data.maxAttempts ?? 0, isPublished: data.isPublished,
        questions: data.questions.map((q) => ({ key: q._id, _id: q._id, text: q.text, options: [...q.options], correctIndex: q.correctIndex, explanation: q.explanation || '', points: q.points })),
      }))
      .catch((e) => setServerError(errMsg(e)))
      .finally(() => setLoading(false));
  }, [id, editing]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const patchQ = (i, patch) => setForm((f) => ({ ...f, questions: f.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }));
  const setOpt = (i, o, v) => patchQ(i, { options: form.questions[i].options.map((x, k) => (k === o ? v : x)) });
  const addOpt = (i) => patchQ(i, { options: [...form.questions[i].options, ''] });
  const removeOpt = (i, o) => {
    const q = form.questions[i];
    const correctIndex = q.correctIndex === o ? null : q.correctIndex > o ? q.correctIndex - 1 : q.correctIndex; // removing the correct option leaves the answer unset on purpose
    patchQ(i, { options: q.options.filter((_, k) => k !== o), correctIndex });
  };
  const removeQ = (i) => setForm((f) => ({ ...f, questions: f.questions.filter((_, j) => j !== i) }));

  const save = async (ev) => {
    ev.preventDefault();
    setServerError('');
    const e = validate(form);
    setErrors(e);
    if (e) return;
    setSaving(true);
    const body = {
      title: form.title.trim(), description: form.description.trim(), category: form.category.trim(),
      timeLimit: Number(form.timeLimit), maxAttempts: Number(form.maxAttempts), isPublished: form.isPublished,
      questions: form.questions.map((q) => ({
        ...(q._id && { _id: q._id }), text: q.text.trim(), options: q.options.map((o) => o.trim()),
        correctIndex: q.correctIndex, explanation: q.explanation.trim(), points: Number(q.points),
      })),
    };
    try {
      if (editing) await api.put(`/quizzes/${id}`, body);
      else await api.post('/quizzes', body);
      toast.success(editing ? 'Quiz saved' : 'Quiz created');
      navigate('/admin/quizzes');
    } catch (err) {
      setServerError(errMsg(err));
      setSaving(false);
    }
  };

  if (loading) return <PageLoader label="Loading quiz" />;
  const total = form.questions.reduce((s, q) => s + (Number(q.points) || 0), 0);

  return (
    <form onSubmit={save} noValidate>
      <div className="page-head">
        <div>
          <Link to="/admin/quizzes" className="hint">Back to quizzes</Link>
          <h1>{editing ? 'Edit quiz' : 'New quiz'}</h1>
        </div>
        <div className="row">
          <Link className="btn btn-ghost" to="/admin/quizzes">Cancel</Link>
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save quiz'}</button>
        </div>
      </div>

      <Alert>{serverError}</Alert>
      {errors && <Alert>Fix the highlighted problems, then save again.</Alert>}

      <section className="card">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="title">Title</label>
            <input id="title" type="text" value={form.title} onChange={set('title')} aria-invalid={!!errors?.title} maxLength={120} />
            {errors?.title && <span className="field-error">{errors.title}</span>}
          </div>
          <div className="field">
            <label htmlFor="category">Category</label>
            <input id="category" type="text" value={form.category} onChange={set('category')} aria-invalid={!!errors?.category} maxLength={40} />
            {errors?.category && <span className="field-error">{errors.category}</span>}
          </div>
          <div className="field">
            <label htmlFor="time">Time limit (minutes)</label>
            <input id="time" type="number" min="1" max="180" value={form.timeLimit} onChange={set('timeLimit')} aria-invalid={!!errors?.timeLimit} />
            {errors?.timeLimit && <span className="field-error">{errors.timeLimit}</span>}
          </div>
          <div className="field">
            <label htmlFor="maxAttempts">Attempts per learner</label>
            <input id="maxAttempts" type="number" min="0" max="100" value={form.maxAttempts} onChange={set('maxAttempts')} aria-invalid={!!errors?.maxAttempts} aria-describedby="maxAttempts-hint" />
            <span className="hint" id="maxAttempts-hint">0 = unlimited. Learners see the answer key after each attempt, so use a limit for graded quizzes.</span>
            {errors?.maxAttempts && <span className="field-error">{errors.maxAttempts}</span>}
          </div>
        </div>
        <div className="field">
          <label htmlFor="desc">Description</label>
          <textarea id="desc" value={form.description} onChange={set('description')} maxLength={1000} />
        </div>
        <label className="row" style={{ gap: '.5rem' }}>
          <input type="checkbox" checked={form.isPublished} onChange={(e) => setForm((f) => ({ ...f, isPublished: e.target.checked }))} />
          <span><b>Published</b> <span className="hint">(visible to learners)</span></span>
        </label>
        {errors?.publish && <span className="field-error">{errors.publish}</span>}
      </section>

      <div className="page-head" style={{ marginTop: '2rem', marginBottom: 0 }}>
        <h2 style={{ margin: 0 }}>Questions <span className="muted" style={{ fontWeight: 400 }}>({form.questions.length} · {total} points)</span></h2>
      </div>

      {form.questions.map((q, i) => (
        <section key={q.key} className="card q-editor">
          <div className="q-head">
            <h3 style={{ margin: 0 }}>Question {i + 1}</h3>
            <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--bad)' }} onClick={() => removeQ(i)}>Remove</button>
          </div>
          {errors?.q[i] && <Alert>{errors.q[i]}</Alert>}
          <div className="field">
            <label htmlFor={`qt-${q.key}`}>Question text</label>
            <textarea id={`qt-${q.key}`} style={{ minHeight: 64 }} value={q.text} onChange={(e) => patchQ(i, { text: e.target.value })} maxLength={500} />
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label" style={{ marginBottom: '.4rem' }}>Options <span className="hint">(select the correct answer)</span></legend>
            {q.options.map((opt, o) => (
              <div className="opt-row" key={o}>
                <input type="radio" name={`correct-${q.key}`} checked={q.correctIndex === o} onChange={() => patchQ(i, { correctIndex: o })} aria-label={`Mark option ${o + 1} as correct`} />
                <input type="text" value={opt} onChange={(e) => setOpt(i, o, e.target.value)} placeholder={`Option ${o + 1}`} aria-label={`Option ${o + 1}`} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => removeOpt(i, o)} disabled={q.options.length <= 2} aria-label={`Remove option ${o + 1}`}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => addOpt(i)} disabled={q.options.length >= 6}>Add option</button>
          </fieldset>
          <div className="form-grid" style={{ marginTop: '1rem', gridTemplateColumns: '3fr 1fr' }}>
            <div className="field">
              <label htmlFor={`ex-${q.key}`}>Explanation <span className="hint">(shown after submission)</span></label>
              <input id={`ex-${q.key}`} type="text" value={q.explanation} onChange={(e) => patchQ(i, { explanation: e.target.value })} maxLength={500} />
            </div>
            <div className="field">
              <label htmlFor={`pt-${q.key}`}>Points</label>
              <input id={`pt-${q.key}`} type="number" min="1" max="100" value={q.points} onChange={(e) => patchQ(i, { points: e.target.value })} />
            </div>
          </div>
        </section>
      ))}

      <div className="row" style={{ marginTop: '1rem' }}>
        <button type="button" className="btn btn-ghost" onClick={() => setForm((f) => ({ ...f, questions: [...f.questions, newQuestion()] }))}>Add question</button>
        <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save quiz'}</button>
      </div>
    </form>
  );
}
