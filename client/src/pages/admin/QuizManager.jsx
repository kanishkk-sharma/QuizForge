import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errMsg } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Alert, ConfirmDialog, Empty, PageLoader } from '../../components/ui';

export default function QuizManager() {
  const toast = useToast();
  const [quizzes, setQuizzes] = useState(null);
  const [error, setError] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/quizzes').then((r) => setQuizzes(r.data)).catch((e) => setError(errMsg(e)));
  useEffect(() => { load(); }, []);

  const togglePublish = async (quiz) => {
    try {
      const { data } = await api.patch(`/quizzes/${quiz._id}/publish`);
      setQuizzes((qs) => qs.map((x) => (x._id === quiz._id ? { ...x, isPublished: data.isPublished } : x)));
      toast.success(data.isPublished ? `Published "${quiz.title}"` : `Unpublished "${quiz.title}"`);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/quizzes/${toDelete._id}`);
      setQuizzes((qs) => qs.filter((x) => x._id !== toDelete._id));
      toast.success(`Deleted "${toDelete.title}"`);
      setToDelete(null);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Alert>{error}</Alert>;
  if (!quizzes) return <PageLoader label="Loading quizzes" />;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Manage quizzes</h1>
          <p className="muted">Only published quizzes are visible to learners.</p>
        </div>
        <Link className="btn btn-primary" to="/admin/quizzes/new">New quiz</Link>
      </div>

      {quizzes.length === 0 ? (
        <Empty title="No quizzes yet"><Link to="/admin/quizzes/new">Create your first quiz</Link> to get started.</Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Title</th><th>Category</th><th>Questions</th><th>Time</th><th>Attempts</th><th>Status</th><th /></tr></thead>
            <tbody>
              {quizzes.map((q) => (
                <tr key={q._id}>
                  <td><b>{q.title}</b></td>
                  <td>{q.category}</td>
                  <td>{q.questionCount}</td>
                  <td>{q.timeLimit} min</td>
                  <td>{q.attemptCount}</td>
                  <td><span className={`pill ${q.isPublished ? 'pill-on' : ''}`}>{q.isPublished ? 'Published' : 'Draft'}</span></td>
                  <td className="actions">
                    <button className="btn btn-ghost btn-sm" onClick={() => togglePublish(q)}>{q.isPublished ? 'Unpublish' : 'Publish'}</button>
                    <Link className="btn btn-ghost btn-sm" to={`/admin/quizzes/${q._id}/edit`}>Edit</Link>
                    <button className="btn btn-ghost btn-sm" style={{ color: 'var(--bad)' }} onClick={() => setToDelete(q)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {toDelete && (
        <ConfirmDialog
          danger busy={busy}
          title={`Delete "${toDelete.title}"?`}
          message="This also deletes every attempt made on this quiz. It cannot be undone."
          confirmLabel="Delete quiz"
          onConfirm={remove}
          onCancel={() => setToDelete(null)}
        />
      )}
    </>
  );
}
