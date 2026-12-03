import { Router } from 'express';
import { query } from '../db.js';
import { wrap } from '../utils/http.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// RF-04: clientes que tienen al menos un pedido con cajas pendientes
router.get(
  '/clientes',
  wrap(async (_req, res) => {
    const { rows } = await query(
      `SELECT c.id, c.nombre
         FROM cliente c
        WHERE EXISTS (SELECT 1 FROM pedido p WHERE p.cliente_id = c.id AND p.estatus <> 'terminado')
        ORDER BY c.nombre`
    );
    res.json(rows);
  })
);

// RF-08: pedidos del cliente elegido (sin los terminados); el producto viene con el pedido.
// Sin cliente_id devuelve todos los pedidos con cajas pendientes (lo usa el cuadro de "editar etiqueta").
router.get(
  '/pedidos',
  wrap(async (req, res) => {
    const params = [];
    let filtro = `p.estatus <> 'terminado'`;
    if (req.query.cliente_id) {
      params.push(Number(req.query.cliente_id));
      filtro += ` AND p.cliente_id = $1`;
    }
    const { rows } = await query(
      `SELECT p.numero, p.cliente_id, c.nombre AS cliente, pr.nombre AS producto,
              p.cantidad, p.numero_cajas, p.estatus
         FROM pedido p
         JOIN cliente c ON c.id = p.cliente_id
         JOIN producto pr ON pr.id = p.producto_id
        WHERE ${filtro}
        ORDER BY p.numero`,
      params
    );
    res.json(rows);
  })
);

export default router;
