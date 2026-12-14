import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from './password.js';
import { hashRefreshToken } from './tokens.js';

// Le client Prisma est remplacé par un double : ces tests ne nécessitent pas de base de données.
const db = vi.hoisted(() => ({
  createUser: vi.fn(),
  findUser: vi.fn(),
  createRefreshToken: vi.fn(),
  findRefreshToken: vi.fn(),
  updateRefreshTokens: vi.fn(),
}));
vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    user: { create: db.createUser, findUnique: db.findUser },
    refreshToken: {
      create: db.createRefreshToken,
      findUnique: db.findRefreshToken,
      updateMany: db.updateRefreshTokens,
    },
  },
}));

const { createApp } = await import('../../app.js');

const SECRET = process.env.JWT_ACCESS_SECRET as string;

/** Requête POST telle que l'envoie l'interface MoneyTrack (avec l'en-tête anti-CSRF). */
const post = (path: string) => request(app).post(path).set('X-Requested-With', 'MoneyTrack');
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
    const res = await post('/api/auth/register').send(validInput);

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ id: 'user-1', email: 'lucas.martin@example.com' });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
  });

  it('enregistre un hachage Argon2id et jamais le mot de passe en clair', async () => {
    await post('/api/auth/register').send(validInput);

    const { data } = db.createUser.mock.calls[0]![0];
    expect(data.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(data.passwordHash).not.toContain(PASSWORD);
  });

  it('normalise l’adresse e-mail (minuscules, espaces retirés)', async () => {
    await post('/api/auth/register').send(validInput);

    expect(db.createUser.mock.calls[0]![0].data.email).toBe('lucas.martin@example.com');
  });

  it('refuse un mot de passe trop court avec une erreur 400', async () => {
    const res = await post('/api/auth/register').send({ ...validInput, password: 'court' });

    expect(res.status).toBe(400);
    expect(res.body.details[0].path).toBe('password');
    expect(db.createUser).not.toHaveBeenCalled();
  });

  it('refuse une adresse e-mail déjà utilisée avec une erreur 409', async () => {
    db.createUser.mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
    );

    const res = await post('/api/auth/register').send(validInput);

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
    post('/api/auth/login').send({ email, password });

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

describe('POST /api/auth/refresh', () => {
  const TOKEN = 'jeton-de-rafraichissement-presente-par-le-navigateur';
  const user = { id: 'user-1', email: 'lucas.martin@example.com', firstName: 'Lucas' };

  const storedToken = (overrides: Record<string, unknown> = {}) => ({
    id: 'token-1',
    userId: 'user-1',
    tokenHash: hashRefreshToken(TOKEN),
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    user,
    ...overrides,
  });

  const refresh = (cookie?: string) => {
    const req = post('/api/auth/refresh');
    return cookie ? req.set('Cookie', cookie) : req;
  };

  const setCookieHeader = (res: { headers: Record<string, unknown> }) =>
    ([] as string[]).concat((res.headers['set-cookie'] as string[] | undefined) ?? []).join(';');

  beforeEach(() => {
    db.findRefreshToken.mockResolvedValue(storedToken());
    db.updateRefreshTokens.mockResolvedValue({ count: 1 });
    db.createRefreshToken.mockResolvedValue({});
  });

  it('renvoie un nouveau jeton d’accès et remplace le jeton de rafraîchissement (rotation)', async () => {
    const res = await refresh(`refresh_token=${TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual(user);
    const payload = jwt.verify(res.body.accessToken, SECRET, { algorithms: ['HS256'] });
    expect(payload).toMatchObject({ sub: 'user-1' });

    // L'ancien jeton est révoqué…
    expect(db.findRefreshToken.mock.calls[0]![0].where).toEqual({
      tokenHash: hashRefreshToken(TOKEN),
    });
    expect(db.updateRefreshTokens.mock.calls[0]![0].where).toEqual({
      id: 'token-1',
      revokedAt: null,
    });
    // … et un nouveau, différent, est émis dans le cookie.
    expect(db.createRefreshToken).toHaveBeenCalledTimes(1);
    const newToken = /refresh_token=([^;]+)/.exec(setCookieHeader(res))![1];
    expect(newToken).toBeTruthy();
    expect(newToken).not.toBe(TOKEN);
  });

  it('refuse une requête sans cookie', async () => {
    const res = await refresh();

    expect(res.status).toBe(401);
    expect(db.findRefreshToken).not.toHaveBeenCalled();
  });

  it('refuse un jeton inconnu et efface le cookie', async () => {
    db.findRefreshToken.mockResolvedValue(null);

    const res = await refresh('refresh_token=jeton-inconnu');

    expect(res.status).toBe(401);
    expect(setCookieHeader(res)).toMatch(/refresh_token=;/);
    expect(db.createRefreshToken).not.toHaveBeenCalled();
  });

  it('refuse un jeton expiré', async () => {
    db.findRefreshToken.mockResolvedValue(storedToken({ expiresAt: new Date(Date.now() - 1000) }));

    const res = await refresh(`refresh_token=${TOKEN}`);

    expect(res.status).toBe(401);
    expect(db.createRefreshToken).not.toHaveBeenCalled();
  });

  it('révoque toutes les sessions si un jeton déjà utilisé est présenté à nouveau (vol probable)', async () => {
    db.findRefreshToken.mockResolvedValue(storedToken({ revokedAt: new Date() }));
    db.updateRefreshTokens.mockResolvedValueOnce({ count: 0 });

    const res = await refresh(`refresh_token=${TOKEN}`);

    expect(res.status).toBe(401);
    expect(db.updateRefreshTokens).toHaveBeenCalledTimes(2);
    expect(db.updateRefreshTokens.mock.calls[1]![0].where).toEqual({
      userId: 'user-1',
      revokedAt: null,
    });
    expect(db.createRefreshToken).not.toHaveBeenCalled();
  });
});

describe('POST /api/auth/logout', () => {
  it('révoque le jeton de rafraîchissement en base et efface le cookie', async () => {
    db.updateRefreshTokens.mockResolvedValue({ count: 1 });

    const res = await post('/api/auth/logout').set('Cookie', 'refresh_token=jeton-de-la-session');

    expect(res.status).toBe(204);
    expect(db.updateRefreshTokens.mock.calls[0]![0].where).toEqual({
      tokenHash: hashRefreshToken('jeton-de-la-session'),
      revokedAt: null,
    });
    expect(String(res.headers['set-cookie'])).toMatch(/refresh_token=;/);
  });

  it('répond 204 même sans session, sans toucher à la base', async () => {
    const res = await post('/api/auth/logout');

    expect(res.status).toBe(204);
    expect(db.updateRefreshTokens).not.toHaveBeenCalled();
  });
});

describe('GET /api/auth/me', () => {
  const accessToken = (userId: string) =>
    jwt.sign({}, SECRET, { algorithm: 'HS256', subject: userId, expiresIn: '15m' });

  it('renvoie l’utilisateur identifié par le jeton d’accès', async () => {
    const user = { id: 'user-1', email: 'lucas.martin@example.com', firstName: 'Lucas' };
    db.findUser.mockResolvedValue(user);

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken('user-1')}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user });
    expect(db.findUser.mock.calls[0]![0].where).toEqual({ id: 'user-1' });
    expect(db.findUser.mock.calls[0]![0].select).not.toHaveProperty('passwordHash');
  });

  it('refuse une requête sans jeton d’accès', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(db.findUser).not.toHaveBeenCalled();
  });

  it('refuse un jeton valide dont le compte n’existe plus', async () => {
    db.findUser.mockResolvedValue(null);

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken('compte-supprime')}`);

    expect(res.status).toBe(401);
  });
});

describe('Protection CSRF des routes d’authentification', () => {
  it.each(['/api/auth/register', '/api/auth/login', '/api/auth/refresh', '/api/auth/logout'])(
    'refuse %s sans l’en-tête envoyé par l’interface',
    async (path) => {
      const res = await request(app)
        .post(path)
        .set('Cookie', 'refresh_token=jeton-de-la-session')
        .type('form')
        .send('email=victime@example.com');

      expect(res.status).toBe(403);
      expect(db.createUser).not.toHaveBeenCalled();
      expect(db.findRefreshToken).not.toHaveBeenCalled();
      expect(db.updateRefreshTokens).not.toHaveBeenCalled();
    },
  );

  it('ne demande pas l’en-tête pour une simple lecture (GET)', async () => {
    const res = await request(app).get('/api/auth/me');

    // 401 (pas de jeton d'accès) et non 403 : la protection CSRF ne concerne que les POST
    expect(res.status).toBe(401);
  });
});