import { HttpError } from './http.js';

/**
 * Filtros, orden y paginación para las listas (RF-20), siempre del lado del servidor.
 *
 * columns: { clave: { sql: 'expresión SQL', type: 'text' | 'number' | 'date' } }
 * Las claves y los operadores se validan contra listas blancas; los valores van como parámetros.
 */
const OPERATORS = {
  contains: (c) => `${c}::text ILIKE '%' || $# || '%'`,
  equals: (c, t) => (t === 'text' ? `lower(${c}::text) = lower($#)` : `${c}::text = $#`),
  startsWith: (c) => `${c}::text ILIKE $# || '%'`,
  endsWith: (c) => `${c}::text ILIKE '%' || $#`,
  gt: (c, t) => `${c} > $#::${t === 'date' ? 'timestamptz' : 'numeric'}`,
  lt: (c, t) => `${c} < $#::${t === 'date' ? 'timestamptz' : 'numeric'}`,
};

const escapeLike = (v) => v.replace(/[\\%_]/g, '\\$&');

export function parseListParams(q, columns, { defaultSort, maxPageSize = 100 } = {}) {
  const page = Math.max(0, parseInt(q.page ?? '0', 10) || 0);
  const pageSize = Math.min(maxPageSize, Math.max(1, parseInt(q.pageSize ?? '10', 10) || 10));

  const where = [];
  const params = [];

  const col = q.column;
  const value = q.value;
  if (col && value !== undefined && String(value).trim() !== '') {
    const def = columns[col];
    if (!def) throw new HttpError(400, 'Columna de filtro no válida');
    const op = q.operator || 'contains';
    const build = OPERATORS[op];
    if (!build) throw new HttpError(400, 'Operador de filtro no válido');
    if ((op === 'gt' || op === 'lt') && def.type === 'text') {
      throw new HttpError(400, 'Ese operador no aplica a columnas de texto');
    }
    let v = String(value).trim();
    if (op === 'gt' || op === 'lt') {
      if (def.type === 'number' && Number.isNaN(Number(v))) throw new HttpError(400, 'Valor numérico no válido');
      if (def.type === 'date' && Number.isNaN(Date.parse(v))) throw new HttpError(400, 'Fecha no válida');
    }
    if (op === 'contains' || op === 'startsWith' || op === 'endsWith') v = escapeLike(v);
    params.push(v);
    where.push(build(def.sql, def.type).replace('$#', `$${params.length}`));
  }

  let orderBy = defaultSort || '1';
  if (q.sort) {
    const def = columns[q.sort];
    if (!def) throw new HttpError(400, 'Columna de orden no válida');
    const dir = String(q.order).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    orderBy = `${def.sql} ${dir}`;
    if (defaultSort) orderBy += `, ${defaultSort}`;
  }

  return { page, pageSize, where, params, orderBy };
}

/**
 * Ejecuta la consulta paginada.
 * baseFrom: "FROM ... JOIN ..." ; baseWhere: condiciones fijas (permisos) ya con sus parámetros.
 */
export async function runList(db, { select, from, fixedWhere = [], fixedParams = [], list }) {
  const params = [...fixedParams];
  const conds = [...fixedWhere];
  for (const w of list.where) {
    // reindexar los $n del filtro después de los parámetros fijos
    conds.push(w.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + fixedParams.length}`));
  }
  params.push(...list.params);
  const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

  const total = await db.query(`SELECT count(*)::int AS n ${from} ${whereSql}`, params);
  const rows = await db.query(
    `SELECT ${select} ${from} ${whereSql} ORDER BY ${list.orderBy} LIMIT ${list.pageSize} OFFSET ${list.page * list.pageSize}`,
    params
  );
  return { rows: rows.rows, total: total.rows[0].n, page: list.page, pageSize: list.pageSize };
}

/** Igual que runList pero sin paginar (para exportar a Excel). */
export async function runListAll(db, { select, from, fixedWhere = [], fixedParams = [], list }) {
  const params = [...fixedParams];
  const conds = [...fixedWhere];
  for (const w of list.where) {
    conds.push(w.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + fixedParams.length}`));
  }
  params.push(...list.params);
  const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const rows = await db.query(`SELECT ${select} ${from} ${whereSql} ORDER BY ${list.orderBy}`, params);
  return rows.rows;
}
