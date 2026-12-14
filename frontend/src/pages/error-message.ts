import { ApiError } from '../api/client';

/** Message à afficher à l'utilisateur pour une erreur d'appel à l'API. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return 'Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.';
}
