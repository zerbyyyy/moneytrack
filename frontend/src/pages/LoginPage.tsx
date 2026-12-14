import { useState } from 'react';
import type { SubmitEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { Field } from '../components/Field';
import { FormAlert } from '../components/FormAlert';
import { errorMessage } from './error-message';

interface FieldErrors {
  email?: string;
  password?: string;
}

/** Connexion (US-01) – wireframe « 1. Accès / Connexion ». */
export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const errors: FieldErrors = {};
    if (email.trim() === '') errors.email = 'Saisissez votre adresse e-mail.';
    if (password === '') errors.password = 'Saisissez votre mot de passe.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await login(email, password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from ?? '/', { replace: true });
    } catch (err) {
      setFormError(errorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <main id="contenu" tabIndex={-1} className="auth-page">
      <title>Connexion – MoneyTrack</title>
      <div className="auth-column">
        <header className="auth-header">
          <p className="brand">MoneyTrack</p>
          <h1>Connexion</h1>
          <p className="tagline">Votre budget, sans exploitation de vos données.</p>
        </header>

        <form className="auth-card" onSubmit={handleSubmit} noValidate>
          <FormAlert message={formError} />

          <Field
            id="email"
            label="Adresse e-mail"
            type="email"
            autoComplete="email"
            placeholder="nom@exemple.fr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
          />
          <Field
            id="password"
            label="Mot de passe"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />

          <button type="submit" className="button-primary" disabled={submitting}>
            {submitting ? 'Connexion en cours…' : 'Se connecter'}
          </button>

          <p className="form-note">
            Après 5 tentatives échouées, la connexion est suspendue 15 minutes.
          </p>
        </form>

        <p className="auth-footer">
          Pas encore de compte ? <Link to="/inscription">Créer un compte</Link>
        </p>
      </div>
    </main>
  );
}
