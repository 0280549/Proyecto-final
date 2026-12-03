import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../config.js';
import { query, withTransaction } from '../db.js';
import { HttpError, wrap } from '../utils/http.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = Router();
const googleClient = new OAuth2Client();

// Hash de relleno para que el tiempo de respuesta no delate si el empleado existe
const DUMMY_HASH = bcrypt.hashSync('relleno-no-valido', 10);

/**
 * Abre el turno: cierra cualquier sesión abierta anterior del empleado
 * y registra la fecha y hora de inicio (RF-11, RF-24).
 */
async function abrirTurno(empleado) {
  const sesion = await withTransaction(async (c) => {
    await c.query(`UPDATE sesion SET fin = now() WHERE empleado_id = $1 AND fin IS NULL`, [empleado.id]);
    const { rows } = await c.query(
      `INSERT INTO sesion (empleado_id) VALUES ($1) RETURNING id, inicio`,
      [empleado.id]
    );
    return rows[0];
  });
  return {
    token: signToken(empleado, sesion),
    usuario: {
      id: empleado.id,
      numero: empleado.numero_empleado,
      nombre: `${empleado.nombre} ${empleado.apellido}`,
      rol: empleado.rol,
      turnoInicio: sesion.inicio,
    },
  };
}

// RF-01: número de empleado + contraseña
router.post(
  '/login',
  wrap(async (req, res) => {
    const { numero_empleado: numero, password } = req.body || {};
    if (!/^\d+$/.test(String(numero ?? '').trim()) || !password) {
      throw new HttpError(400, 'Captura el número de empleado y la contraseña');
    }
    const { rows } = await query(`SELECT * FROM empleado WHERE numero_empleado = $1`, [Number(numero)]);
    const emp = rows[0];
    const ok = await bcrypt.compare(String(password), emp ? emp.password_hash : DUMMY_HASH);
    if (!emp || !ok) throw new HttpError(401, 'Número de empleado o contraseña incorrectos');
    if (!emp.activo) throw new HttpError(403, 'El empleado está inactivo');
    res.json(await abrirTurno(emp));
  })
);

// RF-23 / RNF-02: Google. El backend valida primero el token de Google y luego emite su propio JWT.
router.post(
  '/google',
  wrap(async (req, res) => {
    const { credential } = req.body || {};
    if (!credential) throw new HttpError(400, 'Falta la credencial de Google');
    if (!config.googleClientId) throw new HttpError(503, 'El acceso con Google no está configurado');

    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: config.googleClientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new HttpError(401, 'No se pudo validar la cuenta de Google');
    }
    if (!payload?.email || !payload.email_verified) {
      throw new HttpError(401, 'La cuenta de Google no tiene un correo verificado');
    }

    const { rows } = await query(
      `SELECT * FROM empleado WHERE lower(google_email) = lower($1) AND activo = true`,
      [payload.email]
    );
    if (!rows[0]) throw new HttpError(403, 'Ese correo no corresponde a un empleado activo');
    res.json(await abrirTurno(rows[0]));
  })
);

router.get('/me', requireAuth, (req, res) => {
  res.json({ usuario: req.user });
});

// RF-24: cerrar sesión termina el turno
router.post(
  '/logout',
  requireAuth,
  wrap(async (req, res) => {
    await query(`UPDATE sesion SET fin = now() WHERE id = $1 AND fin IS NULL`, [req.user.sesionId]);
    res.json({ ok: true });
  })
);

export default router;
