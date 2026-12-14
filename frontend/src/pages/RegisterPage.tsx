import { registerSchema } from '@moneytrack/shared';
import { useState } from 'react';
import type { SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { Field } from '../components/Field';
import { FormAlert } from '../components/FormAlert';
import { errorMessage } from './error-message';

const PASSWORD_MIN_LENGTH = 12;

type FieldName = 'firstName' | 'lastName' | 'email' | 'password' | 'consent';
type FieldErrors = Partial<Record<FieldName, string>>;

/** Messages en français pour les erreurs de validation (les règles viennent de @moneytrack/shared). */
const FIELD_MESSAGES: Record<Exclude<FieldName, 'consent'>, string> = {
  firstName: 'Saisissez votre prénom.',
  lastName: 'Saisissez votre nom.',
  email: 'Saisissez une adresse e-mail valide, par exemple nom@exemple.fr.',
  password: `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`,
};

/** Inscription (US-01) – wireframe « 1. Accès / Inscription ». */
export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [values, setValues] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const passwordLongEnough = values.password.length >= PASSWORD_MIN_LENGTH;

  function update(name: keyof typeof values, value: string) {
    setValues((previous) => ({ ...previous, [name]: value }));
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    // Mêmes règles de validation que l'API, grâce au schéma Zod partagé
    const parsed = registerSchema.safeParse(values);
    const errors: FieldErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as Exclude<FieldName, 'consent'>;
        errors[field] ??= FIELD_MESSAGES[field];
      }
    }
    if (!consent) {
      errors.consent = 'Vous devez accepter la politique de confidentialité pour créer un compte.';
    }
    setFieldErrors(errors);
    if (!parsed.success || !consent) return;

    setSubmitting(true);
    try {
      await register(parsed.data);
      navigate('/', { replace: true });
    } catch (err) {
      setFormError(errorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <main id="contenu" tabIndex={-1} className="auth-page">
      <title>Créer un compte – MoneyTrack</title>
      <div className="auth-column auth-column-wide">
        <header className="auth-header">
          <p className="brand">MoneyTrack</p>
          <h1>Créer un compte</h1>
        </header>

        <form className="auth-card" onSubmit={handleSubmit} noValidate>
          <FormAlert message={formError} />

          <div className="field-row">
            <Field
              id="firstName"
              label="Prénom"
              autoComplete="given-name"
              value={values.firstName}
              onChange={(e) => update('firstName', e.target.value)}
              error={fieldErrors.firstName}
            />
            <Field
              id="lastName"
              label="Nom"
              autoComplete="family-name"
              value={values.lastName}
              onChange={(e) => update('lastName', e.target.value)}
              error={fieldErrors.lastName}
            />
          </div>

          <Field
            id="email"
            label="Adresse e-mail"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={(e) => update('email', e.target.value)}
            error={fieldErrors.email}
          />
          <Field
            id="password"
            label="Mot de passe"
            type="password"
            autoComplete="new-password"
            value={values.password}
            onChange={(e) => update('password', e.target.value)}
            error={fieldErrors.password}
            hintId="password-rules"
          />

          <div id="password-rules" className="password-rules">
            <p
              aria-live="polite"
              className={passwordLongEnough ? 'rule rule-ok' : 'rule'}
              data-testid="password-rule"
            >
              <span aria-hidden="true">{passwordLongEnough ? '✓' : '○'}</span> Au moins{' '}
              {PASSWORD_MIN_LENGTH} caractères
              <span className="visually-hidden">
                {passwordLongEnough ? ' : règle respectée' : ' : règle non respectée'}
              </span>
            </p>
            <p className="rule-tip">Conseil : une phrase de passe est plus facile à retenir.</p>
          </div>

          <div className="checkbox-field">
            <input
              id="consent"
              name="consent"
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              aria-invalid={fieldErrors.consent ? true : undefined}
              aria-describedby={fieldErrors.consent ? 'consent-erreur' : undefined}
            />
            <label htmlFor="consent">
              J’ai lu la politique de confidentialité : mes données ne sont ni revendues ni
              partagées.
            </label>
          </div>
          {fieldErrors.consent && (
            <p id="consent-erreur" className="field-error">
              {fieldErrors.consent}
            </p>
          )}

          <button type="submit" className="button-primary" disabled={submitting}>
            {submitting ? 'Création du compte…' : 'Créer mon compte'}
          </button>
        </form>

        <p className="auth-footer">
          Déjà inscrit ? <Link to="/connexion">Se connecter</Link>
        </p>
      </div>
    </main>
  );
}
