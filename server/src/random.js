import crypto from 'node:crypto';

/** Flottant uniforme dans [0,1) issu du CSPRNG (et non de Math.random). */
export const randFloat = () => crypto.randomInt(0, 2 ** 40) / 2 ** 40;
export const randInt = n => crypto.randomInt(0, n);
export const pick = arr => arr[randInt(arr.length)];
export const randomId = (prefix) => `${prefix}_${crypto.randomBytes(9).toString('base64url')}`;

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
