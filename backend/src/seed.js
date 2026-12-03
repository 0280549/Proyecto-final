import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { query } from './db.js';

/** Crea el administrador inicial si no existe (ADMIN_NUMERO / ADMIN_PASSWORD). */
export async function seedAdmin() {
  if (!config.adminNumero || !config.adminPassword) {
    console.warn('[seed] ADMIN_NUMERO/ADMIN_PASSWORD no definidos: no se crea administrador inicial');
    return;
  }
  const numero = Number(config.adminNumero);
  if (!Number.isInteger(numero) || numero <= 0) {
    console.warn('[seed] ADMIN_NUMERO debe ser un entero positivo');
    return;
  }
  const hash = await bcrypt.hash(config.adminPassword, 10);
  const res = await query(
    `INSERT INTO empleado (nombre, apellido, turno, rol, password_hash, numero_empleado)
     VALUES ('Administrador', 'Inicial', 'Matutino', 'administrador', $1, $2)
     ON CONFLICT (numero_empleado) DO NOTHING`,
    [hash, numero]
  );
  if (res.rowCount) console.log(`[seed] Administrador inicial creado (empleado ${numero})`);
}

const MIGRACION_001 = fileURLToPath(
  new URL('./migrations/001_etiquetas_eliminadas_no_cuentan.sql', import.meta.url)
);

/**
 * Comprueba que exista el esquema (db/schema.sql) y aplica la migración 001 si falta.
 * La migración es idempotente; se detecta revisando si recalcular_estatus() ya filtra "eliminada".
 * Es la misma que db/migrations/001_etiquetas_eliminadas_no_cuentan.sql.
 */
export async function applyMigrations() {
  const { rows } = await query(`SELECT to_regclass('public.pedido') AS t`);
  if (!rows[0].t) {
    throw new Error(
      'La base de datos no tiene las tablas del sistema. Ejecuta primero db/schema.sql en Supabase.'
    );
  }
  const def = await query(
    `SELECT pg_get_functiondef('public.recalcular_estatus(integer)'::regprocedure) AS def`
  );
  if (/eliminada/.test(def.rows[0].def)) return;

  console.log('[db] Aplicando migración 001 (las etiquetas eliminadas no cuentan)...');
  await query(await readFile(MIGRACION_001, 'utf8'));
  console.log('[db] Migración 001 aplicada');
}
