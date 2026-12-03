import { config, validateConfig } from './config.js';
import { pool } from './db.js';
import { createApp } from './app.js';
import { applyMigrations, seedAdmin } from './seed.js';

validateConfig();

await applyMigrations();
await seedAdmin();

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`API escuchando en el puerto ${config.port}`);
  console.log(`CORS permitido para: ${config.corsOrigins.join(', ')}`);
});

const apagar = () => {
  server.close(() => pool.end().then(() => process.exit(0)));
};
process.on('SIGTERM', apagar);
process.on('SIGINT', apagar);
