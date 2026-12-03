import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { query } from './db.js';
import authRoutes from './routes/auth.js';
import catalogoRoutes from './routes/catalogo.js';
import etiquetasRoutes from './routes/etiquetas.js';
import pedidosRoutes from './routes/pedidos.js';
import empleadosRoutes from './routes/empleados.js';
import reportesRoutes from './routes/reportes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // detrás de Nginx

  // RNF-07: solo se aceptan peticiones del origen del frontend (CORS_ORIGINS).
  // Express es el ÚNICO que agrega los encabezados Access-Control-*: Nginx y Cloudflare no los tocan.
  app.use(
    cors({
      origin(origin, cb) {
        // Peticiones sin Origin (curl, health checks de Docker) no son de navegador: se dejan pasar.
        if (!origin || config.corsOrigins.includes(origin)) return cb(null, true);
        cb(null, false);
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      exposedHeaders: ['X-Caja', 'X-Piezas', 'Content-Disposition'],
      maxAge: 600,
    })
  );

  app.use(express.json({ limit: '100kb' }));

  app.get('/health', async (_req, res) => {
    try {
      await query('SELECT 1');
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/catalogo', catalogoRoutes);
  app.use('/api/etiquetas', etiquetasRoutes);
  app.use('/api/pedidos', pedidosRoutes);
  app.use('/api/empleados', empleadosRoutes);
  app.use('/api/reportes', reportesRoutes);

  app.use((_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.status) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON no válido' });
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'El archivo es demasiado grande' });
    // Errores levantados por los triggers de la BD (RAISE EXCEPTION) → mensaje claro
    if (err.code === 'P0001') return res.status(409).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  });

  return app;
}
