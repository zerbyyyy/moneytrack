import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions } from 'express';
import jwt from 'jsonwebtoken';
import { getEnv } from '../../config/env.js';

/** Durée de vie du jeton d'accès (préconisation de sécurité du dossier de cadrage). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Durée de vie du jeton de rafraîchissement : la session expire après 7 jours d'inactivité. */
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const REFRESH_COOKIE_NAME = 'refresh_token';

/**
 * Cookie du jeton de rafraîchissement :
 * - httpOnly : illisible par JavaScript, donc hors de portée d'une attaque XSS ;
 * - secure : envoyé uniquement en HTTPS (localhost est accepté par les navigateurs) ;
 * - sameSite strict : jamais envoyé depuis un autre site (protection CSRF) ;
 * - path : envoyé uniquement aux routes d'authentification.
 */
export const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/api/auth',
  maxAge: REFRESH_TOKEN_TTL_MS,
};

/** Options pour effacer le cookie : mêmes attributs, sans durée de vie. */
export const clearRefreshCookieOptions: CookieOptions = {
  httpOnly: refreshCookieOptions.httpOnly,
  secure: refreshCookieOptions.secure,
  sameSite: refreshCookieOptions.sameSite,
  path: refreshCookieOptions.path,
};

/** Jeton d'accès JWT signé en HS256, porteur de l'identifiant de l'utilisateur (sub). */
export function signAccessToken(userId: string): string {
  return jwt.sign({}, getEnv().JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  });
}

/** Jeton de rafraîchissement : 256 bits aléatoires, opaques (ce n'est pas un JWT). */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Seule l'empreinte SHA-256 du jeton est stockée en base : une fuite de la base ne donne aucune session. */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
