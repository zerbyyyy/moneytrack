import { loginSchema, registerSchema } from '@moneytrack/shared';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { HttpError } from '../../lib/http-error.js';
import { prisma } from '../../lib/prisma.js';
import { hashPassword, verifyPassword } from './password.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_MS,
  generateRefreshToken,
  hashRefreshToken,
  refreshCookieOptions,
  signAccessToken,
} from './tokens.js';

/** Champs de l'utilisateur renvoyés au client : jamais le hachage du mot de passe. */
const publicUserFields = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  createdAt: true,
} as const;

/** Message identique quelle que soit la cause, pour ne pas révéler si un compte existe. */
const INVALID_CREDENTIALS = 'Adresse e-mail ou mot de passe incorrect';

/** Violation de la contrainte d'unicité (ici : e-mail déjà utilisé), code Prisma P2002. */
function isUniqueConstraintError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 'P2002';
}

/**
 * Hachage factice, calculé une seule fois : quand l'e-mail est inconnu, on vérifie quand même
 * un mot de passe pour que la réponse prenne le même temps (pas d'énumération par le temps de réponse).
 */
let dummyHash: Promise<string> | undefined;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword('mot-de-passe-factice-pour-egaliser-le-temps');
  return dummyHash;
}

const tooManyAttempts = {
  error: 'Trop de tentatives de connexion, réessayez dans quelques minutes',
};

export function createAuthRouter() {
  const router = Router();

  // Limites strictes sur la connexion (risque R-03) : seuls les échecs sont comptés.
  const loginLimiterByIp = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: tooManyAttempts,
  });
  const loginLimiterByAccount = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: tooManyAttempts,
    keyGenerator: (req) =>
      `compte:${String(req.body?.email ?? '')
        .trim()
        .toLowerCase()}`,
  });

  /** Inscription (US-01). */
  router.post('/register', async (req, res) => {
    const input = registerSchema.parse(req.body);
    const passwordHash = await hashPassword(input.password);

    try {
      const user = await prisma.user.create({
        data: {
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
        },
        select: publicUserFields,
      });
      res.status(201).json({ user });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new HttpError(409, 'Un compte existe déjà avec cette adresse e-mail');
      }
      throw err;
    }
  });

  /** Connexion (US-01) : jeton d'accès dans la réponse, jeton de rafraîchissement en cookie. */
  router.post('/login', loginLimiterByIp, loginLimiterByAccount, async (req, res) => {
    const input = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { email: input.email } });
    const passwordOk = user
      ? await verifyPassword(user.passwordHash, input.password)
      : await verifyPassword(await getDummyHash(), input.password).then(() => false);

    if (!user || !passwordOk) {
      throw new HttpError(401, INVALID_CREDENTIALS);
    }

    const refreshToken = generateRefreshToken();
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    });

    res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions);
    res.json({
      accessToken: signAccessToken(user.id),
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        createdAt: user.createdAt,
      },
    });
  });

  return router;
}