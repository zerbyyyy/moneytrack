import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './auth-context';

function SessionLoading() {
  return (
    <main id="contenu" tabIndex={-1} className="page-loading">
      <p role="status">Chargement de votre session…</p>
    </main>
  );
}

/** Pages réservées aux utilisateurs connectés : sinon, redirection vers la connexion. */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <SessionLoading />;
  if (status === 'anonymous') {
    return <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

/** Pages de connexion et d'inscription : inutiles une fois connecté. */
export function GuestOnly() {
  const { status } = useAuth();

  if (status === 'loading') return <SessionLoading />;
  if (status === 'authenticated') return <Navigate to="/" replace />;
  return <Outlet />;
}
