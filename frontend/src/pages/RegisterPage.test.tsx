import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../api/client';
import { jsonResponse, lucas, lucasSession, mockApi, renderApp } from '../test/utils';

afterEach(() => {
  setAccessToken(null);
  vi.unstubAllGlobals();
});

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function fillValidForm() {
  fill('Prénom', 'Lucas');
  fill('Nom', 'Martin');
  fill('Adresse e-mail', 'lucas.martin@example.com');
  fill('Mot de passe', 'un-mot-de-passe-solide');
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Créer mon compte' }));

describe('Page d’inscription', () => {
  let fetchMock: ReturnType<typeof mockApi>;

  beforeEach(() => {
    fetchMock = mockApi({
      'POST /api/auth/refresh': () => jsonResponse({ error: 'Session expirée' }, 401),
      'POST /api/auth/register': () => jsonResponse({ user: lucas }, 201),
      'POST /api/auth/login': () => jsonResponse(lucasSession),
    });
  });

  it('indique en direct si le mot de passe respecte la règle des 12 caractères', async () => {
    renderApp('/inscription');
    const rule = await screen.findByTestId('password-rule');

    fill('Mot de passe', 'court');
    expect(rule).toHaveTextContent('règle non respectée');

    fill('Mot de passe', 'une-phrase-de-passe');
    expect(rule).toHaveTextContent('règle respectée');
    expect(screen.getByLabelText('Mot de passe')).toHaveAccessibleDescription(
      /Au moins 12 caractères/,
    );
  });

  it('exige l’acceptation de la politique de confidentialité', async () => {
    renderApp('/inscription');
    await screen.findByLabelText('Prénom');
    fillValidForm();
    submit();

    expect(
      screen.getByText(/Vous devez accepter la politique de confidentialité/),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/auth/register', expect.anything());
  });

  it('valide les champs avec les mêmes règles que l’API', async () => {
    renderApp('/inscription');
    await screen.findByLabelText('Prénom');
    fill('Adresse e-mail', 'pas-une-adresse');
    fill('Mot de passe', 'court');
    submit();

    expect(screen.getByText('Saisissez votre prénom.')).toBeInTheDocument();
    expect(screen.getByText(/Saisissez une adresse e-mail valide/)).toBeInTheDocument();
    expect(screen.getByText(/au moins 12 caractères\.$/)).toBeInTheDocument();
  });

  it('crée le compte, connecte l’utilisateur et affiche l’accueil', async () => {
    renderApp('/inscription');
    await screen.findByLabelText('Prénom');
    fillValidForm();
    fireEvent.click(screen.getByLabelText(/J’ai lu la politique de confidentialité/));
    submit();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bonjour Lucas' }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/register', expect.anything());
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/login', expect.anything());
  });

  it('affiche l’erreur de l’API si l’adresse est déjà utilisée', async () => {
    mockApi({
      'POST /api/auth/refresh': () => jsonResponse({ error: 'Session expirée' }, 401),
      'POST /api/auth/register': () =>
        jsonResponse({ error: 'Un compte existe déjà avec cette adresse e-mail' }, 409),
    });
    renderApp('/inscription');
    await screen.findByLabelText('Prénom');
    fillValidForm();
    fireEvent.click(screen.getByLabelText(/J’ai lu la politique de confidentialité/));
    submit();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Un compte existe déjà avec cette adresse e-mail',
    );
  });
});
