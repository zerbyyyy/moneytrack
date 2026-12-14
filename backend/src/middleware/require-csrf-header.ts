import type { RequestHandler } from 'express';
import { HttpError } from '../lib/http-error.js';

/**
 * Protection CSRF par en-tête personnalisé (recommandation OWASP pour les API appelées en JavaScript).
 *
 * Un site malveillant peut faire envoyer un formulaire vers l'API, mais il ne peut pas y ajouter
 * d'en-tête personnalisé : pour cela, il devrait passer par fetch, et le navigateur exigerait alors
 * une autorisation CORS que l'API n'accorde à aucun autre site.
 *
 * Elle complète l'attribut SameSite=Strict du cookie de rafraîchissement (défense en profondeur).
 */
export const CSRF_HEADER = 'X-Requested-With';
export const CSRF_HEADER_VALUE = 'MoneyTrack';

export const requireCsrfHeader: RequestHandler = (req, _res, next) => {
  if (req.get(CSRF_HEADER) !== CSRF_HEADER_VALUE) {
    next(new HttpError(403, 'Requête refusée'));
    return;
  }
  next();
};