import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from './password.js';

// Le client Prisma est remplacé par un double : ces tests ne nécessitent pas de base de données.
const db = vi.hoisted(() => ({
  createUser: vi.fn(),
  findUser: vi.fn(),
  createRefreshToken: vi.fn(),
}));
vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    user: { create: db.createUser, findUnique: db.findUser },
    refreshToken: { create: db.createRefreshToken },
  },
}));

const { createApp } = await import('../../app.js');

const SECRET = process.env.JWT_ACCESS_SECRET as string;
const PASSWORD = 'un-mot-de-passe-solide';

let app: ReturnType<typeof createApp>;

beforeEach(() => {
  vi.clearAllMocks();
  // Une application neuve par test : les compteurs de limitation de débit repartent de zéro.
  app = createApp();
});

describe('POST /api/auth/register', () => {
  const validInput = {
    email: 'Lucas.Martin@Example.com ',
    password: PASSWORD,
    firstName: 'Lucas',
    lastName: 'Martin',
  };

  beforeEach(() => {
    db.createUser.mockImplementation(({ data }) =>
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

    const { data } = db.createUser.mock.calls[0]![0];
    expect(data.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(data.passwordHash).not.toContain(PASSWORD);
  });

  it('normalise l’adresse e-mail (minuscules, espaces retirés)', async () => {
    await request(app).post('/api/auth/register').send(validInput);

    expect(db.createUser.mock.calls[0]![0].data.email).toBe('lucas.martin@example.com');
  });

  it('refuse un mot de passe trop court avec une erreur 400', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...validInput, password: 'court' });

    expect(res.status).toBe(400);
    expect(res.body.details[0].path).toBe('password');
    expect(db.createUser).not.toHaveBeenCalled();
  });

  it('refuse une adresse e-mail déjà utilisée avec une erreur 409', async () => {
    db.createUser.mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
    );

    const res = await request(app).post('/api/auth/register').send(validInput);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'Un compte existe déjà avec cette adresse e-mail' });
  });
});

describe('POST /api/auth/login', () => {
  let storedUser: Record<string, unknown>;

  beforeAll(async () => {
    storedUser = {
      id: 'user-1',
      email: 'lucas.martin@example.com',
      passwordHash: await hashPassword(PASSWORD),
      firstName: 'Lucas',
      lastName: 'Martin',
      createdAt: new Date('2026-12-14T12:00:00Z'),
    };
  });

  beforeEach(() => {
    db.findUser.mockImplementation(({ where }) =>
      Promise.resolve(where.email === storedUser.email ? storedUser : null),
    );
    db.createRefreshToken.mockResolvedValue({});
  });

  const login = (email: string, password: string) =>
    request(app).post('/api/auth/login').send({ email, password });

  it('renvoie un jeton d’accès valide de 15 minutes et l’utilisateur', async () => {
    const res = await login('Lucas.Martin@example.com', PASSWORD);

    expect(res.status).toBe(200);
    expect(res.body.expiresIn).toBe(900);
    expect(res.body.user).toMatchObject({ id: 'user-1', email: 'lucas.martin@example.com' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);

    const payload = jwt.verify(res.body.accessToken, SECRET, { algorithms: ['HS256'] });
    expect(payload).toMatchObject({ sub: 'user-1' });
  });

  it('place le jeton de rafraîchissement dans un cookie httpOnly, Secure et SameSite=Strict', async () => {
    const res = await login('lucas.martin@example.com', PASSWORD);

    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).join(';');
    expect(cookie).toMatch(/^refresh_token=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/auth/);
  });

  it('stocke en base l’empreinte du jeton de rafraîchissement, jamais le jeton lui-même', async () => {
    const res = await login('lucas.martin@example.com', PASSWORD);

    const token = /refresh_token=([^;]+)/.exec(String(res.headers['set-cookie']))![1]!;
    const { data } = db.createRefreshToken.mock.calls[0]![0];
    expect(data.userId).toBe('user-1');
    expect(data.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(data.tokenHash).not.toBe(token);
    expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('refuse un mauvais mot de passe avec un message générique', async () => {
    const res = await login('lucas.martin@example.com', 'mauvais-mot-de-passe');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Adresse e-mail ou mot de passe incorrect' });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('répond exactement pareil pour une adresse inconnue (pas d’énumération des comptes)', async () => {
    const res = await login('inconnu@example.com', PASSWORD);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Adresse e-mail ou mot de passe incorrect' });
  });

  it('bloque un compte après 5 échecs, même avec le bon mot de passe ensuite', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await login('lucas.martin@example.com', 'mauvais')).status).toBe(401);
    }

    const res = await login('lucas.martin@example.com', PASSWORD);
    expect(res.status).toBe(429);
  });

  it('ne compte pas les connexions réussies dans la limite', async () => {
    for (let i = 0; i < 6; i++) {
      expect((await login('lucas.martin@example.com', PASSWORD)).status).toBe(200);
    }
  });
});