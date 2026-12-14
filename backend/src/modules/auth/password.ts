import argon2 from 'argon2';

/**
 * Hachage des mots de passe en Argon2id (préconisation de sécurité du dossier de cadrage, risque R-03).
 * Paramètres : recommandations OWASP (19 Mio de mémoire, 2 itérations, 1 thread).
 */
const HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, HASH_OPTIONS);
}

/** Retourne false au lieu de lever une erreur si le hachage stocké est invalide. */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}
