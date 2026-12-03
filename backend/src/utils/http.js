export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Envuelve handlers async para que los errores lleguen al manejador de Express. */
export const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export function toInt(value, nombre = 'valor') {
  const s = String(value ?? '').trim();
  if (!/^\d+$/.test(s)) throw new HttpError(400, `${nombre} debe ser un entero positivo`);
  const n = Number(s);
  if (!Number.isSafeInteger(n)) throw new HttpError(400, `${nombre} no es válido`);
  return n;
}
