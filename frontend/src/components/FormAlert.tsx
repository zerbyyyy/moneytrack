import { useEffect, useRef } from 'react';

/**
 * Zone d'erreur en tête de formulaire (role="alert") : annoncée par les lecteurs d'écran
 * et focalisée pour que l'utilisateur au clavier la voie immédiatement.
 */
export function FormAlert({ message }: { message: string | null }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (message) ref.current?.focus();
  }, [message]);

  if (!message) return null;
  return (
    <div ref={ref} role="alert" tabIndex={-1} className="form-alert">
      {message}
    </div>
  );
}
