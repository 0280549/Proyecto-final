import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../db.js';
import { HttpError, toInt, wrap } from '../utils/http.js';
import { parseListParams, runList } from '../utils/list.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('administrador'));

const TURNOS = ['Matutino', 'Vespertino', 'Nocturno'];
const ROLES = ['operador', 'administrador'];

const COLUMNAS = {
  numero_empleado: { sql: 'numero_empleado', type: 'number' },
  nombre: { sql: 'nombre', type: 'text' },
  apellido: { sql: 'apellido', type: 'text' },
  turno: { sql: 'turno', type: 'text' },
  rol: { sql: 'rol', type: 'text' },
  google_email: { sql: 'google_email', type: 'text' },
  activo: { sql: `(CASE WHEN activo THEN 'sí' ELSE 'no' END)`, type: 'text' },
};

// La contraseña (hash) nunca sale en la lista
const SELECT = `id, numero_empleado, nombre, apellido, turno, rol, google_email, activo`;
const FROM = `FROM empleado`;

router.get(
  '/',
  wrap(async (req, res) => {
    const list = parseListParams(req.query, COLUMNAS, { defaultSort: 'numero_empleado' });
    res.json(await runList({ query }, { select: SELECT, from: FROM, list }));
  })
);

function limpiar(body, { creando }) {
  const out = {};
  const txt = (v) => (typeof v === 'string' ? v.trim() : '');

  if (creando || body.numero_empleado !== undefined) {
    out.numero_empleado = toInt(body.numero_empleado, 'número de empleado');
    if (out.numero_empleado === 0) throw new HttpError(400, 'El número de empleado debe ser mayor que cero');
  }
  for (const campo of ['nombre', 'apellido']) {
    if (creando || body[campo] !== undefined) {
      out[campo] = txt(body[campo]);
      if (!out[campo]) throw new HttpError(400, `El campo ${campo} es obligatorio`);
    }
  }
  if (creando || body.turno !== undefined) {
    if (!TURNOS.includes(body.turno)) throw new HttpError(400, 'Turno no válido');
    out.turno = body.turno;
  }
  if (creando || body.rol !== undefined) {
    if (!ROLES.includes(body.rol)) throw new HttpError(400, 'Rol no válido');
    out.rol = body.rol;
  }
  if (body.google_email !== undefined) {
    const mail = txt(body.google_email).toLowerCase();
    if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new HttpError(400, 'Correo de Google no válido');
    out.google_email = mail || null;
  }
  if (body.activo !== undefined) out.activo = Boolean(body.activo);

  if (body.password !== undefined && body.password !== '') {
    if (typeof body.password !== 'string' || body.password.length < 6) {
      throw new HttpError(400, 'La contraseña debe tener al menos 6 caracteres');
    }
    out.password = body.password;
  } else if (creando) {
    throw new HttpError(400, 'La contraseña es obligatoria al agregar un empleado');
  }
  return out;
}

function traducirError(err) {
  if (err.code === '23505') {
    if (/numero_empleado/.test(err.constraint || '')) return new HttpError(409, 'Ya existe un empleado con ese número');
    if (/google_email/.test(err.constraint || '')) return new HttpError(409, 'Ese correo de Google ya está asignado');
  }
  return err;
}

// RF-16: agregar
router.post(
  '/',
  wrap(async (req, res) => {
    const d = limpiar(req.body || {}, { creando: true });
    try {
      const { rows } = await query(
        `INSERT INTO empleado (numero_empleado, nombre, apellido, turno, rol, google_email, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING ${SELECT}`,
        [d.numero_empleado, d.nombre, d.apellido, d.turno, d.rol, d.google_email ?? null, await bcrypt.hash(d.password, 10)]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      throw traducirError(err);
    }
  })
);

// RF-16: editar y desactivar/activar (no se borra nunca)
router.patch(
  '/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id, 'id');
    const d = limpiar(req.body || {}, { creando: false });

    const empleado = await withTransaction(async (c) => {
      const act = await c.query('SELECT * FROM empleado WHERE id = $1 FOR UPDATE', [id]);
      if (!act.rowCount) throw new HttpError(404, 'Empleado no encontrado');
      const actual = act.rows[0];

      const quedaAdminActivo =
        (d.rol ?? actual.rol) === 'administrador' && (d.activo ?? actual.activo) === true;
      if (actual.rol === 'administrador' && actual.activo && !quedaAdminActivo) {
        if (id === req.user.id) {
          throw new HttpError(409, 'No puedes quitarte el rol de administrador ni desactivarte a ti mismo');
        }
        const otros = await c.query(
          `SELECT 1 FROM empleado WHERE rol = 'administrador' AND activo = true AND id <> $1 LIMIT 1`,
          [id]
        );
        if (!otros.rowCount) throw new HttpError(409, 'Debe quedar al menos un administrador activo');
      }

      const sets = [];
      const params = [];
      const set = (col, val) => {
        params.push(val);
        sets.push(`${col} = $${params.length}`);
      };
      for (const k of ['numero_empleado', 'nombre', 'apellido', 'turno', 'rol', 'google_email', 'activo']) {
        if (k in d) set(k, d[k]);
      }
      if (d.password) set('password_hash', await bcrypt.hash(d.password, 10));
      if (!sets.length) throw new HttpError(400, 'No hay cambios que guardar');

      params.push(id);
      const { rows } = await c.query(
        `UPDATE empleado SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${SELECT}`,
        params
      );
      // Un empleado desactivado pierde su turno abierto: su token deja de servir
      if (d.activo === false) {
        await c.query(`UPDATE sesion SET fin = now() WHERE empleado_id = $1 AND fin IS NULL`, [id]);
      }
      return rows[0];
    }).catch((err) => {
      throw traducirError(err);
    });

    res.json(empleado);
  })
);

export default router;
