import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Le client Prisma est remplacé par un double : ces tests ne nécessitent pas de base de données.
const { createUser } = vi.hoisted(() => ({ createUser: vi.fn() }));
vi.mock('../../lib/prisma.js', () => ({ prisma: { user: { create: createUser } } }));

const { createApp } = await import('../../app.js');
const app = createApp();

const validInput = {
  email: 'Lucas.Martin@Example.com ',
  password: 'un-mot-de-passe-solide',
  firstName: 'Lucas',
  lastName: 'Martin',
};

describe('POST /api/auth/register', () => {
  beforeEach(() => {
    createUser.mockReset();
    createUser.mockImplementation(({ data }) =>
      Promise.resolve({
        id: 'user-1',
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        createdAt: new Date('2026-12-14T12:00:00Z'),
      }),
    );
  });

  it('crée le compte et renvoie l’utilisateur sans aucune donnée de mot de passe', async () => {
    const res = await request(app).post('/api/auth/register').send(validInput);

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ id: 'user-1', email: 'lucas.martin@example.com' });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
  });

  it('enregistre un hachage Argon2id et jamais le mot de passe en clair', async () => {
    await request(app).post('/api/auth/register').send(validInput);

    const { data } = createUser.mock.calls[0]![0];
    expect(data.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(data.passwordHash).not.toContain(validInput.password);
  });

  it('normalise l’adresse e-mail (minuscules, espaces retirés)', async () => {
    await request(app).post('/api/auth/register').send(validInput);

    expect(createUser.mock.calls[0]![0].data.email).toBe('lucas.martin@example.com');
  });

  it('refuse un mot de passe trop court avec une erreur 400', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...validInput, password: 'court' });

    expect(res.status).toBe(400);
    expect(res.body.details[0].path).toBe('password');
    expect(createUser).not.toHaveBeenCalled();
  });

  it('refuse une adresse e-mail déjà utilisée avec une erreur 409', async () => {
    createUser.mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
    );

    const res = await request(app).post('/api/auth/register').send(validInput);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'Un compte existe déjà avec cette adresse e-mail' });
  });
});