import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.js';

describe('password', () => {
  it('produit un hachage Argon2id qui ne contient pas le mot de passe', async () => {
    const hash = await hashPassword('un-mot-de-passe-solide');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain('un-mot-de-passe-solide');
  });

  it('produit un hachage différent à chaque appel (sel aléatoire)', async () => {
    const [a, b] = await Promise.all([hashPassword('identique'), hashPassword('identique')]);
    expect(a).not.toBe(b);
  });

  it('accepte le bon mot de passe et refuse un mauvais', async () => {
    const hash = await hashPassword('un-mot-de-passe-solide');
    expect(await verifyPassword(hash, 'un-mot-de-passe-solide')).toBe(true);
    expect(await verifyPassword(hash, 'mauvais-mot-de-passe')).toBe(false);
  });

  it('renvoie false pour un hachage invalide au lieu de planter', async () => {
    expect(await verifyPassword('pas-un-hachage', 'peu-importe')).toBe(false);
  });
});
