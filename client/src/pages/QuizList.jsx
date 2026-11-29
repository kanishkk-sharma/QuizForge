import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errMsg } from '../api/client';
import { Alert, Empty, PageLoader } from '../components/ui';
import { scoreTone } from '../utils';

export default function QuizList() {
  const [quizzes, setQuizzes] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');

  useEffect(() => {
    api.get('/quizzes').then((r) => setQuizzes(r.data)).catch((e) => setError(errMsg(e)));
  }, []);

  const categories = useMemo(() => [...new Set((quizzes || []).map((q) => q.category))].sort(), [quizzes]);
  const shown = useMemo(
    () => (quizzes || []).filter((q) =>
      (!category || q.category === category) &&
      (!search || q.title.toLowerCase().includes(search.toLowerCase()) || q.description.toLowerCase().includes(search.toLowerCase()))),
    [quizzes, search, category]
  );

  if (error) return <Alert>{error}</Alert>;
  if (!quizzes) return <PageLoader label="Loading quizzes" />;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Quizzes</h1>
          <p className="muted">Each quiz is timed. Your answers submit automatically when the clock runs out.</p>
        </div>
      </div>

      <div className="toolbar">
        <input type="search" placeholder="Search quizzes" aria-label="Search quizzes" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      {shown.length === 0 ? (
        <Empty title={quizzes.length ? 'No quizzes match your search' : 'No quizzes yet'}>
          {quizzes.length ? 'Try a different search or category.' : 'Check back soon. New quizzes appear here once they are published.'}
        </Empty>
      ) : (
        <div className="grid-cards">
          {shown.map((q) => (
            <article key={q._id} className="card quiz-card">
              <div className="row between">
                <span className="tag">{q.category}</span>
                {q.myBest !== null && <span className={`tone-${scoreTone(q.myBest)}`} style={{ fontWeight: 600, fontSize: '.88rem' }}>Best {q.myBest}%</span>}
              </div>
              <h3>{q.title}</h3>
              <p>{q.description || 'No description provided.'}</p>
              <div className="meta">
                <span>{q.questionCount} questions</span>
                <span>{q.timeLimit} min</span>
                <span>{q.totalPoints} points</span>
              </div>
              <div className="foot">
                <span className="hint">
                  {q.maxAttempts > 0 ? `Attempted ${q.myTries} of ${q.maxAttempts}` : q.myTries ? `Attempted ${q.myTries}×` : 'Not attempted yet'}
                </span>
                {q.maxAttempts > 0 && q.myTries >= q.maxAttempts && !q.myOpen ? (
                  <span className="hint" style={{ fontWeight: 600 }}>No attempts left</span>
                ) : (
                  <Link className="btn btn-primary btn-sm" to={`/quiz/${q._id}`}>
                    {q.myOpen ? 'Resume quiz' : q.myTries ? 'Try again' : 'Start quiz'}
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
