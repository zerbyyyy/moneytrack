import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../api/client';
import { jsonResponse, lucasSession, mockApi, renderApp } from '../test/utils';

const notLoggedIn = () => jsonResponse({ error: 'Session expirée' }, 401);

afterEach(() => {
  setAccessToken(null);
  vi.unstubAllGlobals();
});

describe('Page de connexion', () => {
  beforeEach(() => {
    mockApi({
      'POST /api/auth/refresh': notLoggedIn,
      'POST /api/auth/login': (init) => {
        const { password } = JSON.parse(String(init?.body));
        return password === 'un-mot-de-passe-solide'
          ? jsonResponse(lucasSession)
          : jsonResponse({ error: 'Adresse e-mail ou mot de passe incorrect' }, 401);
      },
    });
  });

  async function fillAndSubmit(email: string, password: string) {
    fireEvent.change(await screen.findByLabelText('Adresse e-mail'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Se connecter' }));
  }

  it('redirige vers la connexion un visiteur non connecté', async () => {
    renderApp('/');

    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument();
  });

  it('signale les champs vides sans appeler l’API', async () => {
    renderApp('/connexion');
    fireEvent.click(await screen.findByRole('button', { name: 'Se connecter' }));

    expect(screen.getByText('Saisissez votre adresse e-mail.')).toBeInTheDocument();
    expect(screen.getByLabelText('Adresse e-mail')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Mot de passe')).toHaveAccessibleDescription(
      'Saisissez votre mot de passe.',
    );
  });

  it('affiche le message de l’API dans une alerte en cas d’échec', async () => {
    renderApp('/connexion');
    await fillAndSubmit('lucas.martin@example.com', 'mauvais-mot-de-passe');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Adresse e-mail ou mot de passe incorrect');
    expect(alert).toHaveFocus();
  });

  it('connecte l’utilisateur et affiche l’accueil', async () => {
    renderApp('/connexion');
    await fillAndSubmit('lucas.martin@example.com', 'un-mot-de-passe-solide');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bonjour Lucas' }),
    ).toBeInTheDocument();
  });

  it('propose un lien vers la création de compte', async () => {
    renderApp('/connexion');

    fireEvent.click(await screen.findByRole('link', { name: 'Créer un compte' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Créer un compte' })).toBeInTheDocument();
  });
});

describe('Session existante', () => {
  it('restaure la session au chargement grâce au cookie, puis permet de se déconnecter', async () => {
    const fetchMock = mockApi({
      'POST /api/auth/refresh': () => jsonResponse(lucasSession),
      'POST /api/auth/logout': () => jsonResponse(null, 204),
    });
    renderApp('/');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bonjour Lucas' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', expect.anything());
  });
});
