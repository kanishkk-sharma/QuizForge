import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const Brand = () => (
  <span className="brand">
    <svg viewBox="0 0 100 100" width="28" height="28" aria-hidden="true">
      <rect width="100" height="100" rx="24" fill="#162033" />
      <path d="M28 66h44v-8H56V34H44v24H28z" fill="#F2A900" />
    </svg>
    QuizForge
  </span>
);

export default function Layout() {
  const { user, logout } = useAuth();
  const admin = user.role === 'admin';

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Brand />
          <nav className="nav-links" aria-label="Main">
            {admin ? (
              <>
                <NavLink to="/admin" end>Analytics</NavLink>
                <NavLink to="/admin/quizzes">Manage quizzes</NavLink>
              </>
            ) : (
              <>
                <NavLink to="/" end>Quizzes</NavLink>
                <NavLink to="/attempts">My results</NavLink>
              </>
            )}
          </nav>
          <div className="nav-user">
            <span className="nav-name">{user.name}</span>
            <span className={`pill ${admin ? 'pill-on' : ''}`}>{user.role}</span>
            <button className="btn btn-ghost btn-sm" onClick={logout}>Log out</button>
          </div>
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
    </>
  );
}
