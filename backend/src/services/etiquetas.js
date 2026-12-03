import { HttpError } from '../utils/http.js';

/** Piezas de una caja: 50, salvo la última caja del pedido, que lleva el sobrante (RF-05). */
export function piezasDeCaja(pedido, caja) {
  const { cantidad, piezas_por_caja: ppc, numero_cajas: n } = pedido;
  return caja === n ? cantidad - ppc * (n - 1) : ppc;
}

/** Bloquea el pedido (FOR UPDATE) para serializar a quienes trabajan sobre él. */
export async function lockPedido(client, numero) {
  const { rows } = await client.query(
    `SELECT p.numero, p.cantidad, p.piezas_por_caja, p.numero_cajas, p.estatus,
            p.cliente_id, c.nombre AS cliente, p.producto_id, pr.nombre AS producto
       FROM pedido p
       JOIN cliente c ON c.id = p.cliente_id
       JOIN producto pr ON pr.id = p.producto_id
      WHERE p.numero = $1
      FOR UPDATE OF p`,
    [numero]
  );
  if (!rows[0]) throw new HttpError(404, `El pedido ${numero} no existe`);
  return rows[0];
}

/** Menor número de caja libre del pedido entre las etiquetas no eliminadas (null si ya están todas). */
export async function siguienteCajaLibre(client, pedido) {
  const { rows } = await client.query(
    `SELECT g AS caja
       FROM generate_series(1, $2::int) g
      WHERE NOT EXISTS (
        SELECT 1 FROM etiqueta e
         WHERE e.pedido_numero = $1 AND e.caja = g AND e.eliminada = false)
      ORDER BY g
      LIMIT 1`,
    [pedido.numero, pedido.numero_cajas]
  );
  return rows[0] ? rows[0].caja : null;
}

/** Datos completos de una etiqueta (con pedido, cliente, producto y empleado). */
export async function getEtiqueta(db, id) {
  const { rows } = await db.query(
    `SELECT e.id, e.pedido_numero, c.nombre AS cliente, pr.nombre AS producto,
            e.caja, e.piezas, e.fecha, e.empleado_id, e.eliminada,
            emp.nombre || ' ' || emp.apellido AS empleado
       FROM etiqueta e
       JOIN pedido p ON p.numero = e.pedido_numero
       JOIN cliente c ON c.id = p.cliente_id
       JOIN producto pr ON pr.id = p.producto_id
       LEFT JOIN empleado emp ON emp.id = e.empleado_id
      WHERE e.id = $1`,
    [id]
  );
  return rows[0] || null;
}

/** Crea la siguiente etiqueta del pedido. Debe llamarse dentro de una transacción. */
export async function crearEtiqueta(client, { pedidoNumero, empleadoId }) {
  const pedido = await lockPedido(client, pedidoNumero);
  const caja = await siguienteCajaLibre(client, pedido);
  if (caja === null) throw new HttpError(409, 'Ya se generaron todas las etiquetas de este pedido');
  const piezas = piezasDeCaja(pedido, caja);
  const { rows } = await client.query(
    `INSERT INTO etiqueta (pedido_numero, caja, piezas, empleado_id)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [pedidoNumero, caja, piezas, empleadoId]
  );
  // El trigger trg_actualizar_estatus ya dejó el pedido en "progreso" o "terminado".
  return getEtiqueta(client, rows[0].id);
}

/** Cambia el pedido de una etiqueta (RF "editar"). Dentro de una transacción. */
export async function cambiarPedido(client, { etiquetaId, nuevoPedido, empleadoId }) {
  const actual = await getEtiqueta(client, etiquetaId);
  if (!actual || actual.eliminada) throw new HttpError(404, 'Etiqueta no encontrada');
  if (actual.pedido_numero === nuevoPedido) {
    throw new HttpError(400, 'La etiqueta ya pertenece a ese pedido');
  }

  // Bloqueo en orden ascendente para evitar interbloqueos entre dos ediciones cruzadas
  const locked = {};
  for (const n of [actual.pedido_numero, nuevoPedido].sort((x, y) => x - y)) {
    locked[n] = await lockPedido(client, n);
  }
  const destino = locked[nuevoPedido];

  const caja = await siguienteCajaLibre(client, destino);
  if (caja === null) {
    throw new HttpError(409, 'El pedido nuevo ya tiene todas sus etiquetas; el cambio se rechaza');
  }
  const piezas = piezasDeCaja(destino, caja);

  await client.query(
    `UPDATE etiqueta SET pedido_numero = $2, caja = $3, piezas = $4 WHERE id = $1`,
    [etiquetaId, nuevoPedido, caja, piezas]
  );
  await client.query(
    `INSERT INTO bitacora_etiqueta (etiqueta_id, empleado_id, accion) VALUES ($1, $2, 'editar')`,
    [etiquetaId, empleadoId]
  );
  // Los triggers recalculan el estatus del pedido de origen y del nuevo.
  return getEtiqueta(client, etiquetaId);
}

/** Eliminación lógica: se conserva la fila y la bitácora; la caja queda libre. */
export async function eliminarEtiqueta(client, { etiquetaId, empleadoId }) {
  const actual = await getEtiqueta(client, etiquetaId);
  if (!actual || actual.eliminada) throw new HttpError(404, 'Etiqueta no encontrada');
  await lockPedido(client, actual.pedido_numero);
  await client.query(
    `UPDATE etiqueta SET eliminada = true, fecha_eliminacion = now() WHERE id = $1`,
    [etiquetaId]
  );
  await client.query(
    `INSERT INTO bitacora_etiqueta (etiqueta_id, empleado_id, accion) VALUES ($1, $2, 'eliminar')`,
    [etiquetaId, empleadoId]
  );
}
