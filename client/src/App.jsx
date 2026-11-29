import { Link, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import AuthPage from './pages/AuthPage';
import QuizList from './pages/QuizList';
import QuizTake from './pages/QuizTake';
import Result from './pages/Result';
import MyAttempts from './pages/MyAttempts';
import Dashboard from './pages/admin/Dashboard';
import QuizManager from './pages/admin/QuizManager';
import QuizEditor from './pages/admin/QuizEditor';

const NotFound = () => (
  <div className="center-block">
    <h1>Page not found</h1>
    <p className="muted">The page you are looking for does not exist.</p>
    <Link className="btn btn-primary" to="/">Go home</Link>
  </div>
);

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />

      <Route element={<ProtectedRoute />}>
        {/* Focused, nav-free screen while a quiz is running */}
        <Route element={<ProtectedRoute roles={['user']} />}>
          <Route path="/quiz/:id" element={<QuizTake />} />
        </Route>

        <Route element={<Layout />}>
          <Route path="/results/:id" element={<Result />} />

          <Route element={<ProtectedRoute roles={['user']} />}>
            <Route path="/" element={<QuizList />} />
            <Route path="/attempts" element={<MyAttempts />} />
          </Route>

          <Route element={<ProtectedRoute roles={['admin']} />}>
            <Route path="/admin" element={<Dashboard />} />
            <Route path="/admin/quizzes" element={<QuizManager />} />
            <Route path="/admin/quizzes/new" element={<QuizEditor />} />
            <Route path="/admin/quizzes/:id/edit" element={<QuizEditor />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
