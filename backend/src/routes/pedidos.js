import { Router } from 'express';
import multer from 'multer';
import { parse } from 'csv-parse/sync';
import { pool, query, withTransaction } from '../db.js';
import { config } from '../config.js';
import { HttpError, toInt, wrap } from '../utils/http.js';
import { parseListParams, runList } from '../utils/list.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const COLUMNAS = {
  numero: { sql: 'p.numero', type: 'number' },
  cantidad: { sql: 'p.cantidad', type: 'number' },
  producto: { sql: 'pr.nombre', type: 'text' },
  cliente: { sql: 'c.nombre', type: 'text' },
  fecha: { sql: 'p.fecha', type: 'date' },
  estatus: { sql: 'p.estatus', type: 'text' },
};

const SELECT = `p.numero, p.cantidad, pr.nombre AS producto, c.nombre AS cliente, p.fecha,
  p.estatus, p.numero_cajas, a.etiquetas_hechas, a.porcentaje_avance,
  NOT EXISTS (SELECT 1 FROM etiqueta e WHERE e.pedido_numero = p.numero) AS eliminable`;
const FROM = `FROM pedido p
  JOIN cliente c ON c.id = p.cliente_id
  JOIN producto pr ON pr.id = p.producto_id
  JOIN pedido_avance a ON a.pedido_numero = p.numero`;

// RF-13: lista con estatus y porcentaje de avance
router.get(
  '/',
  requireRole('administrador'),
  wrap(async (req, res) => {
    const list = parseListParams(req.query, COLUMNAS, { defaultSort: 'p.numero' });
    res.json(await runList({ query }, { select: SELECT, from: FROM, list }));
  })
);

// ---------- Importación CSV (RF-12, RF-25) ----------
const COLUMNAS_CSV = ['id_pedido', 'id_cliente', 'cliente', 'producto', 'cantidad'];

const esEnteroPositivo = (v) => /^\d+$/.test(v) && Number.isSafeInteger(Number(v)) && Number(v) > 0;

/** Valida una fila; devuelve el motivo del error o null. */
function validarFila(r) {
  const vacios = COLUMNAS_CSV.filter((c) => !String(r[c] ?? '').trim()).filter((c) => c !== 'cantidad');
  if (vacios.length) return `Campos vacíos: ${vacios.join(', ')}`;
  if (!esEnteroPositivo(r.id_pedido)) return 'id_pedido debe ser un entero mayor que cero';
  if (!esEnteroPositivo(r.id_cliente)) return 'id_cliente debe ser un entero mayor que cero';
  if (!String(r.cantidad ?? '').trim()) return 'Campos vacíos: cantidad';
  if (!esEnteroPositivo(r.cantidad)) return 'cantidad debe ser un entero mayor que cero';
  return null;
}

router.post(
  '/importar',
  requireRole('administrador'),
  upload.single('archivo'),
  wrap(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Selecciona un archivo CSV (campo "archivo")');

    let registros;
    try {
      registros = parse(req.file.buffer, {
        columns: (header) => header.map((h) => String(h).trim().toLowerCase()),
        bom: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
        info: true,
      });
    } catch (err) {
      throw new HttpError(400, `No se pudo leer el CSV: ${err.message}`);
    }

    // El encabezado debe traer las cinco columnas
    const primera = registros[0]?.record;
    if (primera) {
      const faltan = COLUMNAS_CSV.filter((c) => !(c in primera));
      if (faltan.length) {
        throw new HttpError(400, `Al CSV le faltan las columnas: ${faltan.join(', ')}`);
      }
    }

    const importados = [];
    const omitidos = [];
    const errores = [];
    const vistos = new Set();

    await withTransaction(async (c) => {
      for (const { record: r, info } of registros) {
        const fila = info.lines;
        const motivo = validarFila(r);
        if (motivo) {
          errores.push({ fila, id_pedido: r.id_pedido || null, motivo });
          continue;
        }
        const numero = Number(r.id_pedido);
        if (vistos.has(numero)) {
          omitidos.push({ fila, id_pedido: numero, motivo: 'id_pedido repetido en el mismo archivo' });
          continue;
        }
        vistos.add(numero);

        await c.query('SAVEPOINT fila');
        try {
          const existe = await c.query('SELECT 1 FROM pedido WHERE numero = $1', [numero]);
          if (existe.rowCount) {
            omitidos.push({ fila, id_pedido: numero, motivo: 'El id_pedido ya existe en el sistema' });
            await c.query('RELEASE SAVEPOINT fila');
            continue;
          }

          // Cliente por id_cliente; si ya existe con otro nombre se conserva el existente
          const idCliente = Number(r.id_cliente);
          await c.query(
            `INSERT INTO cliente (id, nombre) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
            [idCliente, r.cliente.trim()]
          );

          // Producto por nombre, sin distinguir mayúsculas ni espacios sobrantes
          const nombreProducto = r.producto.trim().replace(/\s+/g, ' ');
          let prod = await c.query(
            `SELECT id FROM producto WHERE lower(btrim(nombre)) = lower($1)`,
            [nombreProducto]
          );
          if (!prod.rowCount) {
            prod = await c.query(`INSERT INTO producto (nombre) VALUES ($1) RETURNING id`, [nombreProducto]);
          }

          await c.query(
            `INSERT INTO pedido (numero, cliente_id, producto_id, cantidad, piezas_por_caja)
             VALUES ($1, $2, $3, $4, $5)`,
            [numero, idCliente, prod.rows[0].id, Number(r.cantidad), config.piezasPorCaja]
          );
          importados.push({ fila, id_pedido: numero });
          await c.query('RELEASE SAVEPOINT fila');
        } catch (err) {
          await c.query('ROLLBACK TO SAVEPOINT fila');
          let msg = err.message;
          if (err.code === '23505' && /cliente_nombre_key/.test(err.constraint || '')) {
            msg = 'Ese nombre de cliente ya existe con otro id_cliente';
          } else if (err.code === '22003') {
            msg = 'Un número está fuera del rango permitido';
          }
          errores.push({ fila, id_pedido: numero, motivo: msg });
        }
      }
    });

    res.json({
      total: registros.length,
      importados: importados.length,
      omitidos,
      errores,
      detalle_importados: importados,
    });
  })
);

// RF-14: solo si está 'no iniciada' y nunca ha tenido etiquetas
router.delete(
  '/:numero',
  requireRole('administrador'),
  wrap(async (req, res) => {
    const numero = toInt(req.params.numero, 'numero');
    await withTransaction(async (c) => {
      const p = await c.query('SELECT estatus FROM pedido WHERE numero = $1 FOR UPDATE', [numero]);
      if (!p.rowCount) throw new HttpError(404, 'El pedido no existe');
      if (p.rows[0].estatus !== 'no_iniciada') {
        throw new HttpError(409, 'Solo se pueden eliminar pedidos no iniciados');
      }
      const e = await c.query('SELECT 1 FROM etiqueta WHERE pedido_numero = $1 LIMIT 1', [numero]);
      if (e.rowCount) {
        throw new HttpError(409, 'El pedido ya tuvo etiquetas generadas y no se puede eliminar');
      }
      await c.query('DELETE FROM pedido WHERE numero = $1', [numero]);
    });
    res.json({ ok: true });
  })
);

export default router;
