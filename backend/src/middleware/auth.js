import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db.js';
import { HttpError, wrap } from '../utils/http.js';

/** Firma nuestro propio JWT (vigencia de 8 h) con los datos del turno. */
export function signToken(empleado, sesion) {
  return jwt.sign(
    {
      sub: empleado.id,
      numero: empleado.numero_empleado,
      nombre: `${empleado.nombre} ${empleado.apellido}`,
      rol: empleado.rol,
      sesionId: sesion.id,
      turnoInicio: sesion.inicio instanceof Date ? sesion.inicio.toISOString() : sesion.inicio,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

/**
 * Exige Authorization: Bearer <JWT>. Además de la firma y la vigencia,
 * comprueba que el turno (sesion) siga abierto y que el empleado siga activo:
 * así un token viejo deja de servir cuando el empleado inicia sesión de nuevo
 * (el sistema cierra la sesión anterior) o cuando lo desactivan.
 */
export const requireAuth = wrap(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Falta el token de autenticación');

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new HttpError(401, 'Sesión expirada o token inválido');
  }

  const { rows } = await query(
    `SELECT s.id AS sesion_id, s.inicio, s.fin, e.id, e.rol, e.activo, e.nombre, e.apellido, e.numero_empleado
       FROM sesion s JOIN empleado e ON e.id = s.empleado_id
      WHERE s.id = $1 AND e.id = $2`,
    [payload.sesionId, payload.sub]
  );
  const row = rows[0];
  if (!row || row.fin !== null) throw new HttpError(401, 'La sesión ya no está abierta');
  if (!row.activo) throw new HttpError(401, 'El empleado está inactivo');

  req.user = {
    id: row.id,
    numero: row.numero_empleado,
    nombre: `${row.nombre} ${row.apellido}`,
    rol: row.rol,
    sesionId: row.sesion_id,
    turnoInicio: row.inicio,
  };
  next();
});

/** Cada rol ve únicamente sus módulos. */
export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.rol)) {
    return next(new HttpError(403, 'No tienes permiso para esta acción'));
  }
  next();
};
