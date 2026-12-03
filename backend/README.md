# Backend — Empresa BIC control de etiquetas

API REST en **Node.js + Express** con **PostgreSQL**. Autenticación con **JWT propio** (8 h) y con **Google**.
Genera las etiquetas en PDF (430 × 300 px) y los reportes en Excel.

## Requisitos

- Node.js 20 o superior
- Una base PostgreSQL con `db/schema.sql` ya aplicado (la migración 001 la aplica el backend al arrancar)

## Correr en local (sin Docker)

```bash
cd backend
cp .env.example .env        # y edita DATABASE_URL, JWT_SECRET, etc.
npm install
npm run dev                 # http://localhost:8001
```

Para tener una BD local rápido: `docker compose -f ../deploy/docker-compose.dev.yml up -d postgres`
y usa `DATABASE_URL=postgresql://bic:bic@localhost:5432/bic` con `DATABASE_SSL=false`.

Al arrancar, el backend crea el **administrador inicial** con `ADMIN_NUMERO` y `ADMIN_PASSWORD`
(la contraseña se guarda cifrada con bcrypt; después se cambia desde la pantalla Empleados).
Si falta la migración 001 la aplica solo (`src/migrations/`), y si la BD no tiene las tablas de `schema.sql` se detiene con un mensaje claro.

## Variables de entorno

| Variable | Para qué |
|---|---|
| `PORT` | Puerto (8001) |
| `DATABASE_URL` | Conexión a PostgreSQL |
| `DATABASE_SSL` | `true` para Supabase/Neon, `false` para el Postgres local |
| `JWT_SECRET` | Clave para firmar los tokens (larga y aleatoria) |
| `JWT_EXPIRES_IN` | Vigencia del token (`8h`) |
| `GOOGLE_CLIENT_ID` | ID de cliente OAuth de Google (si va vacío, `/api/auth/google` responde 503) |
| `CORS_ORIGINS` | Orígenes permitidos, separados por coma (producción: `https://aym-fe.jorgeup.fun`) |
| `ADMIN_NUMERO`, `ADMIN_PASSWORD` | Administrador inicial |
| `APP_TIMEZONE` | Zona horaria de las fechas en los Excel (por defecto `America/Mexico_City`) |

## Endpoints principales

Todos van bajo `/api` y, salvo el login, exigen `Authorization: Bearer <token>`.

| Método y ruta | Rol | Qué hace |
|---|---|---|
| `POST /auth/login` · `POST /auth/google` | — | Inician sesión y abren el turno |
| `POST /auth/logout` · `GET /auth/me` | ambos | Cierra el turno · datos del usuario |
| `GET /catalogo/clientes` · `/catalogo/pedidos` | ambos | Listas desplegables |
| `GET /etiquetas/preview?pedido=` | operador | PDF de la siguiente etiqueta (no guarda) |
| `POST /etiquetas` | operador | Guarda la siguiente etiqueta del pedido |
| `GET /etiquetas` | ambos | Lista (operador: las suyas del turno; admin: todas) |
| `GET /etiquetas/:id/pdf` · `PATCH /etiquetas/:id` · `POST /etiquetas/:id/reimprimir` | ambos | Ver · cambiar pedido · registrar reimpresión |
| `DELETE /etiquetas/:id` | operador | Eliminación lógica de una etiqueta propia del turno |
| `GET /etiquetas/export` | admin | Lista en Excel |
| `GET /reportes/turno` | operador | Reporte del turno en Excel |
| `GET /pedidos` · `POST /pedidos/importar` · `DELETE /pedidos/:n` | admin | Lista · importar CSV · eliminar |
| `GET/POST/PATCH /empleados` | admin | Alta, edición y desactivación |

Las listas aceptan `page`, `pageSize`, `sort`, `order`, `column`, `operator` (`contains`, `equals`, `startsWith`,
`endsWith`, `gt`, `lt`) y `value`. Las columnas y operadores se validan contra listas blancas.

## Cómo se garantiza la consistencia de las cajas

La generación, la edición y el borrado ocurren en una **transacción** que primero bloquea el pedido
(`SELECT … FOR UPDATE`). Así, dos operadores en el mismo pedido nunca obtienen la misma caja ni superan el número
de cajas; además, el índice único `(pedido, caja)` y los triggers de la BD son la última barrera.

## Pruebas

Las pruebas de integración usan una BD **de pruebas** (¡borran los datos!):

```bash
TEST_DATABASE_URL=postgresql://bic:bic@localhost:5432/bic npm test
```

## Docker

```bash
docker build -t bic-backend .
```

El contenedor escucha en el puerto 8001 y **no** publica puertos por sí solo: en producción solo Nginx los publica
(ver `deploy/`).
