import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errMsg } from '../api/client';
import { Alert, Empty, PageLoader } from '../components/ui';
import { fmtDate, fmtDuration, scoreTone } from '../utils';

export default function MyAttempts() {
  const [attempts, setAttempts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/attempts/mine').then((r) => setAttempts(r.data)).catch((e) => setError(errMsg(e)));
  }, []);

  if (error) return <Alert>{error}</Alert>;
  if (!attempts) return <PageLoader label="Loading your results" />;

  const avg = attempts.length ? Math.round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length) : 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My results</h1>
          <p className="muted">{attempts.length ? `${attempts.length} attempts · ${avg}% average score` : 'Every attempt you finish is saved here.'}</p>
        </div>
      </div>

      {attempts.length === 0 ? (
        <Empty title="No attempts yet">
          <Link to="/">Take your first quiz</Link> and your score will show up here.
        </Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Quiz</th><th>Score</th><th>Percent</th><th>Time</th><th>Date</th><th /></tr>
            </thead>
            <tbody>
              {attempts.map((a) => (
                <tr key={a._id}>
                  <td><b>{a.quizTitle}</b>{a.autoSubmitted && <span className="pill" style={{ marginLeft: '.5rem' }}>auto-submitted</span>}</td>
                  <td>{a.score}/{a.totalPoints}</td>
                  <td className={`tone-${scoreTone(a.percentage)}`} style={{ fontWeight: 600 }}>{a.percentage}%</td>
                  <td>{fmtDuration(a.timeTaken)}</td>
                  <td>{fmtDate(a.submittedAt)}</td>
                  <td className="actions"><Link className="btn btn-ghost btn-sm" to={`/results/${a._id}`}>Review</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
