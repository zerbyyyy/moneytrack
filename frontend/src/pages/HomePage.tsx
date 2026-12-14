import { useAuth } from '../auth/auth-context';

/** Page d'accueil provisoire après connexion : le tableau de bord arrive avec l'US-07. */
export function HomePage() {
  const { user, logout } = useAuth();

  return (
    <>
      <title>Accueil – MoneyTrack</title>
      <header className="site-header">
        <p className="logo">MoneyTrack</p>
        <button type="button" className="button-secondary" onClick={() => void logout()}>
          Se déconnecter
        </button>
      </header>
      <main id="contenu" tabIndex={-1}>
        <h1>Bonjour {user?.firstName}</h1>
        <p>Votre tableau de bord arrive bientôt.</p>
      </main>
    </>
  );
}
