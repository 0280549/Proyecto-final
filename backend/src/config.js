import 'dotenv/config';

const list = (v) =>
  (v || '')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);

export const config = {
  port: Number(process.env.PORT || 8001),
  databaseUrl: process.env.DATABASE_URL,
  databaseSsl: (process.env.DATABASE_SSL ?? 'true').toLowerCase() !== 'false',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  corsOrigins: list(process.env.CORS_ORIGINS),
  adminNumero: process.env.ADMIN_NUMERO,
  adminPassword: process.env.ADMIN_PASSWORD,
  piezasPorCaja: 50,
};

export function validateConfig() {
  const missing = [];
  if (!config.databaseUrl) missing.push('DATABASE_URL');
  if (!config.jwtSecret) missing.push('JWT_SECRET');
  if (config.corsOrigins.length === 0) missing.push('CORS_ORIGINS');
  if (missing.length) {
    throw new Error(`Faltan variables de entorno: ${missing.join(', ')}`);
  }
}
