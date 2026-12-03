import { Router } from 'express';
import { query } from '../db.js';
import { wrap } from '../utils/http.js';
import { fechaHora, ESTATUS_TEXTO } from '../utils/format.js';
import { agregarHoja, enviarLibro, nuevoLibro } from '../utils/excel.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('operador'));

// RF-11: reporte del turno actual en Excel
//   Hoja 1: etiquetas que el empleado generó desde que inició sesión
//   Hoja 2: porcentaje de avance de los pedidos en los que trabajó
router.get(
  '/turno',
  wrap(async (req, res) => {
    const { id, turnoInicio, nombre, numero } = req.user;

    const etiquetas = await query(
      `SELECT e.id, e.pedido_numero AS pedido, c.nombre AS cliente, pr.nombre AS producto,
              e.caja, e.piezas, e.fecha
         FROM etiqueta e
         JOIN pedido p ON p.numero = e.pedido_numero
         JOIN cliente c ON c.id = p.cliente_id
         JOIN producto pr ON pr.id = p.producto_id
        WHERE e.empleado_id = $1 AND e.fecha >= $2 AND e.eliminada = false
        ORDER BY e.fecha, e.id`,
      [id, turnoInicio]
    );

    // Pedidos en los que trabajó: cualquier etiqueta que generó en el turno (aunque luego la eliminara)
    const avance = await query(
      `SELECT p.numero AS pedido, c.nombre AS cliente, pr.nombre AS producto, p.cantidad,
              a.cajas_totales, a.etiquetas_hechas, a.porcentaje_avance, p.estatus
         FROM pedido p
         JOIN cliente c ON c.id = p.cliente_id
         JOIN producto pr ON pr.id = p.producto_id
         JOIN pedido_avance a ON a.pedido_numero = p.numero
        WHERE p.numero IN (SELECT pedido_numero FROM etiqueta WHERE empleado_id = $1 AND fecha >= $2)
        ORDER BY p.numero`,
      [id, turnoInicio]
    );

    const wb = nuevoLibro();
    const ws = agregarHoja(
      wb,
      'Etiquetas del turno',
      [
        { header: 'ID etiqueta', key: 'id', width: 12 },
        { header: 'Pedido', key: 'pedido', width: 10 },
        { header: 'Cliente', key: 'cliente', width: 34 },
        { header: 'Producto', key: 'producto', width: 14 },
        { header: 'Caja', key: 'caja', width: 8 },
        { header: 'Piezas', key: 'piezas', width: 8 },
        { header: 'Fecha', key: 'fecha', width: 18 },
      ],
      etiquetas.rows.map((r) => ({ ...r, fecha: fechaHora(r.fecha) }))
    );
    ws.addRow([]);
    ws.addRow([`Empleado: ${nombre} (${numero})`]);
    ws.addRow([`Turno iniciado: ${fechaHora(turnoInicio)}  ·  Reporte generado: ${fechaHora(new Date())}`]);

    agregarHoja(
      wb,
      'Avance de pedidos',
      [
        { header: 'Pedido', key: 'pedido', width: 10 },
        { header: 'Cliente', key: 'cliente', width: 34 },
        { header: 'Producto', key: 'producto', width: 14 },
        { header: 'Cantidad', key: 'cantidad', width: 10 },
        { header: 'Cajas totales', key: 'cajas_totales', width: 14 },
        { header: 'Etiquetas generadas', key: 'etiquetas_hechas', width: 20 },
        { header: 'Avance (%)', key: 'porcentaje_avance', width: 12 },
        { header: 'Estatus', key: 'estatus', width: 14 },
      ],
      avance.rows.map((r) => ({ ...r, estatus: ESTATUS_TEXTO[r.estatus] || r.estatus }))
    );

    await enviarLibro(res, wb, `reporte-turno-${numero}.xlsx`);
  })
);

export default router;
