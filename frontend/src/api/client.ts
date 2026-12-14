/**
 * Client HTTP de l'API MoneyTrack.
 *
 * Le jeton d'accès est gardé uniquement en mémoire (jamais dans localStorage) :
 * une faille XSS ne peut pas le lire durablement, et il disparaît à la fermeture de l'onglet.
 * Le jeton de rafraîchissement, lui, est dans un cookie httpOnly géré par le navigateur.
 */

export interface PublicUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  createdAt: string;
}

export interface AuthSession {
  accessToken: string;
  expiresIn: number;
  user: PublicUser;
}

/** Erreur renvoyée par l'API, avec son code HTTP et, le cas échéant, le détail par champ. */
export class ApiError extends Error {
  readonly status: number;
  readonly details: { path: string; message: string }[];

  constructor(status: number, message: string, details: { path: string; message: string }[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

/**
 * En-tête anti-CSRF attendu par l'API sur toutes les requêtes POST : un site malveillant
 * ne peut pas l'ajouter à une requête envoyée vers MoneyTrack.
 */
const CSRF_HEADERS = { 'X-Requested-With': 'MoneyTrack' } as const;

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

/**
 * Un seul renouvellement de session à la fois : si plusieurs requêtes en ont besoin en même temps,
 * elles attendent toutes le même appel. Sinon, le même jeton de rafraîchissement serait présenté
 * deux fois, et l'API (rotation des jetons) y verrait un vol et couperait la session.
 */
let pendingRefresh: Promise<AuthSession | null> | null = null;

export function refreshSession(): Promise<AuthSession | null> {
  pendingRefresh ??= (async () => {
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: CSRF_HEADERS,
        credentials: 'same-origin',
      });
      if (!response.ok) {
        accessToken = null;
        return null;
      }
      const session = (await response.json()) as AuthSession;
      accessToken = session.accessToken;
      return session;
    } catch {
      accessToken = null;
      return null;
    } finally {
      pendingRefresh = null;
    }
  })();
  return pendingRefresh;
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as {
      error?: string;
      details?: { path: string; message: string }[];
    };
    return new ApiError(response.status, body.error ?? 'Une erreur est survenue', body.details);
  } catch {
    return new ApiError(response.status, 'Une erreur est survenue, veuillez réessayer');
  }
}

/**
 * Appel à l'API : ajoute le jeton d'accès, et si celui-ci a expiré (401),
 * renouvelle la session une fois puis rejoue la requête.
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const send = () => {
    const headers = new Headers(init.headers);
    for (const [name, value] of Object.entries(CSRF_HEADERS)) {
      headers.set(name, value);
    }
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (accessToken) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }
    return fetch(path, { ...init, headers, credentials: 'same-origin' });
  };

  let response = await send();

  const canRetry =
    response.status === 401 && accessToken !== null && !path.startsWith('/api/auth/');
  if (canRetry && (await refreshSession())) {
    response = await send();
  }

  if (!response.ok) {
    throw await toApiError(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}