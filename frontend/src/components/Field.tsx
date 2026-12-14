import type { InputHTMLAttributes } from 'react';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  /** Identifiant d'un texte d'aide lié au champ (aria-describedby). */
  hintId?: string;
}

/** Champ de formulaire accessible : libellé associé, erreur annoncée et reliée au champ. */
export function Field({ id, label, error, hintId, ...inputProps }: FieldProps) {
  const errorId = `${id}-erreur`;
  const describedBy = [hintId, error ? errorId : undefined].filter(Boolean).join(' ') || undefined;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...inputProps}
      />
      {error && (
        <p id={errorId} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
