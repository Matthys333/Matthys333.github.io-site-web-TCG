import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);

// Paramètres OWASP (scrypt) : N=2^15, r=8, p=3 ≈ 32 MiB par hachage.
const N = 32768, R = 8, P = 3, KEYLEN = 64;
const MAXMEM = 128 * 1024 * 1024;

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n), r: Number(r), p: Number(p), maxmem: MAXMEM
  });
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

// Hash factice : on le calcule aussi quand l'identifiant n'existe pas,
// pour que le temps de réponse ne révèle pas si un compte existe.
let dummy;
export async function burnDummyHash(password) {
  dummy ??= await hashPassword('dummy-password-for-timing');
  await verifyPassword(password, dummy);
}
