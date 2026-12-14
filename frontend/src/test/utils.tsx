import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../auth/auth-context';

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>;

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Remplace fetch par une fausse API : une fonction par route « MÉTHODE /chemin ».
 * Une route non prévue répond 404, pour repérer facilement un appel inattendu.
 */
export function mockApi(handlers: Record<string, Handler>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`;
    const handler = handlers[key];
    return handler ? handler(init) : jsonResponse({ error: `Route non prévue : ${key}` }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

export const lucas = {
  id: 'user-1',
  email: 'lucas.martin@example.com',
  firstName: 'Lucas',
  lastName: 'Martin',
  createdAt: '2026-12-14T12:00:00.000Z',
};

export const lucasSession = { accessToken: 'jeton-acces', expiresIn: 900, user: lucas };

/** Affiche l'application complète, à l'adresse donnée. */
export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}
