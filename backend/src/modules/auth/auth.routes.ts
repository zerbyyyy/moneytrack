import { loginSchema, registerSchema } from '@moneytrack/shared';
import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { HttpError } from '../../lib/http-error.js';
import { prisma } from '../../lib/prisma.js';
import { requireAuth } from '../../middleware/require-auth.js';
import { requireCsrfHeader } from '../../middleware/require-csrf-header.js';
import { hashPassword, verifyPassword } from './password.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_MS,
  clearRefreshCookieOptions,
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

/** Crée un jeton de rafraîchissement en base (empreinte seulement) et le place dans le cookie. */
async function issueRefreshToken(res: Response, userId: string): Promise<void> {
  const refreshToken = generateRefreshToken();
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    },
  });
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions);
}

/** Session invalide : on efface le cookie et on répond 401. */
function rejectSession(res: Response): never {
  res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions);
  throw new HttpError(401, 'Session expirée, veuillez vous reconnecter');
}

const tooManyAttempts = {
  error: 'Trop de tentatives de connexion, réessayez dans quelques minutes',
};

export function createAuthRouter() {
  const router = Router();

  // Protection CSRF : toutes les requêtes qui modifient l'état (POST) doivent venir de l'interface
  // MoneyTrack. Elle s'ajoute au cookie SameSite=Strict (voir require-csrf-header.ts).
  router.use((req, res, next) => {
    if (req.method === 'POST') {
      requireCsrfHeader(req, res, next);
      return;
    }
    next();
  });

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

    await issueRefreshToken(res, user.id);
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

  /**
   * Renouvellement de session (US-01), avec rotation : chaque jeton de rafraîchissement
   * ne sert qu'une fois et est remplacé par un nouveau.
   * Si un jeton déjà utilisé est présenté à nouveau, il a probablement été volé :
   * toutes les sessions de l'utilisateur sont révoquées.
   */
  router.post('/refresh', async (req, res) => {
    const presented: unknown = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof presented !== 'string' || presented === '') {
      rejectSession(res);
    }

    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(presented) },
      include: { user: { select: publicUserFields } },
    });
    if (!stored || stored.expiresAt.getTime() <= Date.now()) {
      rejectSession(res);
    }

    // Révocation conditionnelle : si deux requêtes utilisent le même jeton en même temps,
    // une seule peut réussir (count === 1).
    const { count } = await prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      // Réutilisation d'un jeton déjà consommé : vol probable, on coupe toutes les sessions.
      await prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      rejectSession(res);
    }

    await issueRefreshToken(res, stored.userId);
    res.json({
      accessToken: signAccessToken(stored.userId),
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: stored.user,
    });
  });

  /**
   * Déconnexion (US-01) : révoque le jeton de rafraîchissement en base et efface le cookie.
   * Toujours 204, même sans session : se déconnecter deux fois n'est pas une erreur.
   */
  router.post('/logout', async (req, res) => {
    const presented: unknown = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof presented === 'string' && presented !== '') {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashRefreshToken(presented), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions);
    res.status(204).end();
  });

  /** Utilisateur connecté (US-01), identifié par le jeton d'accès. */
  router.get('/me', requireAuth, async (req, res) => {
    const userId = req.userId;
    const user = userId
      ? await prisma.user.findUnique({ where: { id: userId }, select: publicUserFields })
      : null;
    if (!user) {
      // Jeton encore valide mais compte supprimé entre-temps
      throw new HttpError(401, 'Authentification requise');
    }
    res.json({ user });
  });

  return router;
}