import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, lucasSession, mockApi } from '../test/utils';
import { ApiError, apiFetch, getAccessToken, refreshSession, setAccessToken } from './client';

afterEach(() => {
  setAccessToken(null);
  vi.unstubAllGlobals();
});

describe('apiFetch', () => {
  it('ajoute le jeton d’accès dans l’en-tête Authorization', async () => {
    setAccessToken('jeton-acces');
    const fetchMock = mockApi({ 'GET /api/comptes': () => jsonResponse({ comptes: [] }) });

    await apiFetch('/api/comptes');

    const headers = new Headers(fetchMock.mock.calls[0]![1]!.headers);
    expect(headers.get('Authorization')).toBe('Bearer jeton-acces');
  });

  it('ajoute l’en-tête anti-CSRF attendu par l’API', async () => {
    const fetchMock = mockApi({
      'POST /api/auth/logout': () => jsonResponse(null, 204),
      'POST /api/auth/refresh': () => jsonResponse(lucasSession),
    });

    await apiFetch('/api/auth/logout', { method: 'POST' });
    await refreshSession();

    for (const [, init] of fetchMock.mock.calls) {
      expect(new Headers(init!.headers).get('X-Requested-With')).toBe('MoneyTrack');
    }
  });

  it('renouvelle la session et rejoue la requête quand le jeton d’accès a expiré', async () => {
    setAccessToken('jeton-expire');
    let calls = 0;
    const fetchMock = mockApi({
      'GET /api/comptes': () =>
        ++calls === 1 ? jsonResponse({ error: 'Jeton expiré' }, 401) : jsonResponse({ ok: true }),
      'POST /api/auth/refresh': () =>
        jsonResponse({ ...lucasSession, accessToken: 'nouveau-jeton' }),
    });

    await expect(apiFetch('/api/comptes')).resolves.toEqual({ ok: true });

    expect(getAccessToken()).toBe('nouveau-jeton');
    const retryHeaders = new Headers(fetchMock.mock.calls[2]![1]!.headers);
    expect(retryHeaders.get('Authorization')).toBe('Bearer nouveau-jeton');
  });

  it('transforme une réponse en erreur ApiError avec le message de l’API', async () => {
    mockApi({
      'POST /api/auth/login': () =>
        jsonResponse({ error: 'Adresse e-mail ou mot de passe incorrect' }, 401),
    });

    const error = await apiFetch('/api/auth/login', { method: 'POST', body: '{}' }).catch(
      (err: unknown) => err,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 401,
      message: 'Adresse e-mail ou mot de passe incorrect',
    });
  });
});

describe('refreshSession', () => {
  it('ne fait qu’un seul appel quand plusieurs renouvellements sont demandés en même temps', async () => {
    const fetchMock = mockApi({ 'POST /api/auth/refresh': () => jsonResponse(lucasSession) });

    const [a, b] = await Promise.all([refreshSession(), refreshSession()]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual(lucasSession);
    expect(b).toEqual(lucasSession);
  });

  it('renvoie null et oublie le jeton quand la session a expiré', async () => {
    setAccessToken('ancien-jeton');
    mockApi({ 'POST /api/auth/refresh': () => jsonResponse({ error: 'Session expirée' }, 401) });

    await expect(refreshSession()).resolves.toBeNull();
    expect(getAccessToken()).toBeNull();
  });
});