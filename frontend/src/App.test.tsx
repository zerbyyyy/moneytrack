import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, mockApi, renderApp } from './test/utils';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('propose un lien d’évitement vers le contenu', async () => {
    mockApi({ 'POST /api/auth/refresh': () => jsonResponse({ error: 'Session expirée' }, 401) });
    renderApp('/connexion');

    expect(screen.getByRole('link', { name: 'Aller au contenu' })).toHaveAttribute(
      'href',
      '#contenu',
    );
    expect(await screen.findByRole('main')).toHaveAttribute('id', 'contenu');
  });

  it('indique que la session est en cours de chargement', async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise<Response>((r) => (answer = r))));
    renderApp('/');

    expect(screen.getByRole('status')).toHaveTextContent('Chargement de votre session');

    // On termine la requête en attente pour ne pas bloquer les tests suivants.
    answer(jsonResponse({ error: 'Session expirée' }, 401));
    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument();
  });

  it('renvoie une adresse inconnue vers l’accueil, donc vers la connexion si non connecté', async () => {
    mockApi({ 'POST /api/auth/refresh': () => jsonResponse({ error: 'Session expirée' }, 401) });
    renderApp('/page-inexistante');

    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument();
  });
});
