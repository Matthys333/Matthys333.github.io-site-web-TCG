import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

/** Valide `data` avec un schéma zod, sinon 400 avec le premier message d'erreur. */
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new HttpError(400, result.error.issues[0]?.message || 'Requête invalide.');
  }
  return result.data;
}

export const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export { z };
