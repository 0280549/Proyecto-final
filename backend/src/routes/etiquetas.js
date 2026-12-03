import { Router } from 'express';
import { pool, query, withTransaction } from '../db.js';
import { HttpError, toInt, wrap } from '../utils/http.js';
import { parseListParams, runList, runListAll } from '../utils/list.js';
import { fechaHora } from '../utils/format.js';
import { agregarHoja, enviarLibro, nuevoLibro } from '../utils/excel.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { generarEtiquetaPdf } from '../services/etiquetaPdf.js';
import {
  cambiarPedido,
  crearEtiqueta,
  eliminarEtiqueta,
  getEtiqueta,
  lockPedido,
  piezasDeCaja,
  siguienteCajaLibre,
} from '../services/etiquetas.js';

const router = Router();
router.use(requireAuth);

const COLUMNAS = {
  id: { sql: 'e.id', type: 'number' },
  pedido: { sql: 'e.pedido_numero', type: 'number' },
  cliente: { sql: 'c.nombre', type: 'text' },
  producto: { sql: 'pr.nombre', type: 'text' },
  caja: { sql: 'e.caja', type: 'number' },
  piezas: { sql: 'e.piezas', type: 'number' },
  fecha: { sql: 'e.fecha', type: 'date' },
  empleado: { sql: `(emp.nombre || ' ' || emp.apellido)`, type: 'text' },
};

const SELECT = `e.id, e.pedido_numero AS pedido, c.nombre AS cliente, pr.nombre AS producto,
  e.caja, e.piezas, e.fecha, (emp.nombre || ' ' || emp.apellido) AS empleado`;
const FROM = `FROM etiqueta e
  JOIN pedido p ON p.numero = e.pedido_numero
  JOIN cliente c ON c.id = p.cliente_id
  JOIN producto pr ON pr.id = p.producto_id
  LEFT JOIN empleado emp ON emp.id = e.empleado_id`;

/**
 * Alcance por rol (RF-09, RF-10, RF-17):
 *  - operador: solo las etiquetas que generó en su turno actual;
 *  - administrador: todas las no eliminadas.
 */
function alcance(user) {
  if (user.rol === 'operador') {
    return {
      fixedWhere: ['e.eliminada = false', 'e.empleado_id = $1', 'e.fecha >= $2'],
      fixedParams: [user.id, user.turnoInicio],
    };
  }
  return { fixedWhere: ['e.eliminada = false'], fixedParams: [] };
}

/** Carga una etiqueta verificando que el usuario pueda tocarla; si no, responde 404. */
async function etiquetaAutorizada(user, id) {
  const e = await getEtiqueta(pool, id);
  if (!e || e.eliminada) throw new HttpError(404, 'Etiqueta no encontrada');
  if (user.rol === 'operador') {
    const propia = e.empleado_id === user.id && new Date(e.fecha) >= new Date(user.turnoInicio);
    if (!propia) throw new HttpError(404, 'Etiqueta no encontrada');
  }
  return e;
}

// RF-06: vista previa en PDF de la siguiente etiqueta del pedido (no guarda nada)
router.get(
  '/preview',
  requireRole('operador'),
  wrap(async (req, res) => {
    const numero = toInt(req.query.pedido, 'pedido');
    const pedido = await lockPedido(pool, numero);
    const caja = await siguienteCajaLibre(pool, pedido);
    if (caja === null) throw new HttpError(409, 'Ya se generaron todas las etiquetas de este pedido');
    const pdf = await generarEtiquetaPdf({
      caja,
      piezas: piezasDeCaja(pedido, caja),
      producto: pedido.producto,
      cliente: pedido.cliente,
      pedido: pedido.numero,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Caja', String(caja));
    res.setHeader('X-Piezas', String(piezasDeCaja(pedido, caja)));
    res.setHeader('Access-Control-Expose-Headers', 'X-Caja, X-Piezas');
    res.send(pdf);
  })
);

// RF-07: guardar la etiqueta. La caja y las piezas las asigna el servidor dentro de una transacción.
router.post(
  '/',
  requireRole('operador'),
  wrap(async (req, res) => {
    const pedidoNumero = toInt(req.body?.pedido_numero, 'pedido_numero');
    const etiqueta = await withTransaction((c) =>
      crearEtiqueta(c, { pedidoNumero, empleadoId: req.user.id })
    );
    res.status(201).json(etiqueta);
  })
);

// RF-09 / RF-17 / RF-20
router.get(
  '/',
  wrap(async (req, res) => {
    const list = parseListParams(req.query, COLUMNAS, { defaultSort: 'e.id DESC' });
    const data = await runList({ query }, { select: SELECT, from: FROM, ...alcance(req.user), list });
    res.json(data);
  })
);

// RF-19: lista de etiquetas en Excel (respeta filtro y orden actuales)
router.get(
  '/export',
  requireRole('administrador'),
  wrap(async (req, res) => {
    const list = parseListParams(req.query, COLUMNAS, { defaultSort: 'e.id DESC' });
    const rows = await runListAll({ query }, { select: SELECT, from: FROM, ...alcance(req.user), list });
    const wb = nuevoLibro();
    agregarHoja(
      wb,
      'Etiquetas',
      [
        { header: 'ID etiqueta', key: 'id', width: 12 },
        { header: 'Pedido', key: 'pedido', width: 10 },
        { header: 'Cliente', key: 'cliente', width: 34 },
        { header: 'Producto', key: 'producto', width: 14 },
        { header: 'Caja', key: 'caja', width: 8 },
        { header: 'Piezas', key: 'piezas', width: 8 },
        { header: 'Fecha', key: 'fecha', width: 18 },
        { header: 'Empleado', key: 'empleado', width: 26 },
      ],
      rows.map((r) => ({ ...r, fecha: fechaHora(r.fecha) }))
    );
    await enviarLibro(res, wb, 'etiquetas.xlsx');
  })
);

router.get(
  '/:id',
  wrap(async (req, res) => {
    res.json(await etiquetaAutorizada(req.user, toInt(req.params.id, 'id')));
  })
);

// RF-10 / RF-18: ver la etiqueta en PDF
router.get(
  '/:id/pdf',
  wrap(async (req, res) => {
    const e = await etiquetaAutorizada(req.user, toInt(req.params.id, 'id'));
    const pdf = await generarEtiquetaPdf({
      caja: e.caja,
      piezas: e.piezas,
      producto: e.producto,
      cliente: e.cliente,
      pedido: e.pedido_numero,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="etiqueta-${e.id}.pdf"`);
    res.send(pdf);
  })
);

// Editar: solo cambia el pedido; cliente y producto cambian con él (y caja/piezas se reasignan)
router.patch(
  '/:id',
  wrap(async (req, res) => {
    const id = toInt(req.params.id, 'id');
    const nuevoPedido = toInt(req.body?.pedido_numero, 'pedido_numero');
    await etiquetaAutorizada(req.user, id);
    const e = await withTransaction((c) =>
      cambiarPedido(c, { etiquetaId: id, nuevoPedido, empleadoId: req.user.id })
    );
    res.json(e);
  })
);

// RF-21: cada reimpresión queda en la bitácora (la impresión en sí la hace el navegador)
router.post(
  '/:id/reimprimir',
  wrap(async (req, res) => {
    const id = toInt(req.params.id, 'id');
    await etiquetaAutorizada(req.user, id);
    await query(
      `INSERT INTO bitacora_etiqueta (etiqueta_id, empleado_id, accion) VALUES ($1, $2, 'reimprimir')`,
      [id, req.user.id]
    );
    res.json({ ok: true });
  })
);

// Eliminación lógica: solo el operador, solo sus etiquetas del turno actual (el admin no la tiene)
router.delete(
  '/:id',
  requireRole('operador'),
  wrap(async (req, res) => {
    const id = toInt(req.params.id, 'id');
    await etiquetaAutorizada(req.user, id);
    await withTransaction((c) => eliminarEtiqueta(c, { etiquetaId: id, empleadoId: req.user.id }));
    res.json({ ok: true });
  })
);

export default router;
