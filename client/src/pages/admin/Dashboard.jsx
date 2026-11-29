import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api, { errMsg } from '../../api/client';
import { Alert, Empty, PageLoader } from '../../components/ui';
import { fmtDate, fmtDuration, scoreTone } from '../../utils';

const axis = { fontSize: 12, fill: '#4b5668' };

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/admin/analytics').then((r) => setData(r.data)).catch((e) => setError(errMsg(e)));
  }, []);

  if (error) return <Alert>{error}</Alert>;
  if (!data) return <PageLoader label="Loading analytics" />;

  const { totals: t } = data;
  const figures = [
    [t.users, 'Learners'],
    [`${t.quizzes}`, `Quizzes (${t.publishedQuizzes} published)`],
    [t.attempts, 'Attempts'],
    [`${t.avgScore}%`, 'Average score'],
    [fmtDuration(t.avgTime), 'Average time'],
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Analytics</h1>
          <p className="muted">How learners are doing across every quiz.</p>
        </div>
        <Link className="btn btn-primary" to="/admin/quizzes/new">New quiz</Link>
      </div>

      <section className="card figures" aria-label="Summary">
        {figures.map(([v, label]) => (
          <div className="fig" key={label}><b>{v}</b><span>{label}</span></div>
        ))}
      </section>

      {t.attempts === 0 ? (
        <div style={{ marginTop: '1rem' }}><Empty title="No attempts yet">Charts appear once learners complete quizzes.</Empty></div>
      ) : (
        <div className="chart-grid">
          <section className="card chart-card wide">
            <h2>Attempts and average score, last 14 days</h2>
            <ResponsiveContainer width="100%" height={270}>
              <ComposedChart data={data.attemptsByDay} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dce1e8" />
                <XAxis dataKey="date" tick={axis} tickLine={false} />
                <YAxis yAxisId="a" allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
                <YAxis yAxisId="s" orientation="right" domain={[0, 100]} tick={axis} tickLine={false} axisLine={false} unit="%" />
                <Tooltip />
                <Legend />
                <Bar yAxisId="a" dataKey="attempts" name="Attempts" fill="#0e7c86" radius={[4, 4, 0, 0]} />
                <Line yAxisId="s" type="monotone" dataKey="avgScore" name="Average score %" stroke="#d98e00" strokeWidth={2.5} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </section>

          <section className="card chart-card">
            <h2>Score distribution</h2>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.scoreDistribution} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dce1e8" />
                <XAxis dataKey="range" tick={axis} tickLine={false} />
                <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
                <Tooltip />
                <Bar dataKey="count" name="Attempts" fill="#162033" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </section>

          <section className="card chart-card">
            <h2>Most attempted quizzes</h2>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data.mostAttempted} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#dce1e8" />
                <XAxis type="number" allowDecimals={false} tick={axis} tickLine={false} />
                <YAxis type="category" dataKey="title" width={130} tick={axis} tickLine={false} tickFormatter={(s) => (s.length > 18 ? `${s.slice(0, 17)}…` : s)} />
                <Tooltip formatter={(v, n, p) => (n === 'Attempts' ? [`${v} (avg ${p.payload.avgScore}%)`, n] : [v, n])} />
                <Bar dataKey="attempts" name="Attempts" fill="#0e7c86" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </section>
        </div>
      )}

      <h2 style={{ marginTop: '1.5rem' }}>Recent attempts</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Learner</th><th>Quiz</th><th>Score</th><th>Time</th><th>When</th><th /></tr></thead>
          <tbody>
            {data.recent.map((a) => (
              <tr key={a._id}>
                <td>{a.user?.name || 'Deleted user'}</td>
                <td>{a.quizTitle}</td>
                <td className={`tone-${scoreTone(a.percentage)}`} style={{ fontWeight: 600 }}>{a.score}/{a.totalPoints} ({a.percentage}%)</td>
                <td>{fmtDuration(a.timeTaken)}</td>
                <td>{fmtDate(a.submittedAt)}</td>
                <td className="actions"><Link className="btn btn-ghost btn-sm" to={`/results/${a._id}`}>View</Link></td>
              </tr>
            ))}
            {data.recent.length === 0 && <tr><td colSpan="6" className="muted">Nothing to show yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
