import { registerSchema } from '@moneytrack/shared';
import { Router } from 'express';
import { HttpError } from '../../lib/http-error.js';
import { prisma } from '../../lib/prisma.js';
import { hashPassword } from './password.js';

export const authRouter = Router();

/** Champs de l'utilisateur renvoyés au client : jamais le hachage du mot de passe. */
const publicUserFields = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  createdAt: true,
} as const;

/** Violation de la contrainte d'unicité (ici : e-mail déjà utilisé), code Prisma P2002. */
function isUniqueConstraintError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 'P2002';
}

/** Inscription (US-01). */
authRouter.post('/register', async (req, res) => {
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