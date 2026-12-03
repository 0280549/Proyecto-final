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

/** Avisa si falta aplicar la migración 001 (el avance contaría etiquetas eliminadas). */
export async function checkMigration() {
  try {
    const { rows } = await query(
      `SELECT pg_get_functiondef('public.recalcular_estatus(integer)'::regprocedure) AS def`
    );
    if (!/eliminada/.test(rows[0].def)) {
      console.warn(
        '[db] AVISO: falta aplicar db/migrations/001_etiquetas_eliminadas_no_cuentan.sql. ' +
          'Sin ella, las etiquetas eliminadas siguen contando para el avance del pedido.'
      );
    }
  } catch (err) {
    console.warn('[db] No se pudo verificar la migración:', err.message);
  }
}
