# Despliegue — AWS EC2 + Docker Compose + Cloudflare

```
Navegador ──HTTPS──► Cloudflare (DNS) ──► IP elástica de la EC2
                                           │
                              ┌────────────▼─────────────┐
                              │ Nginx (80/443)           │ ← único que publica puertos
                              │  aym-fe → frontend:80    │
                              │  aym-be → backend:8001   │
                              └──────┬───────────┬───────┘
                                     │ red interna de Docker
                              frontend (estáticos)   backend (Express) ──SSL──► PostgreSQL externo (Supabase)
                              certbot (renueva certificados)
```

Cuatro contenedores en producción: **frontend, backend, nginx, certbot**. La base de datos NO está en la EC2.

## 1. Base de datos (Supabase)

1. En el **SQL Editor** de Supabase ejecuta `db/schema.sql` (ya lo tienes creado).
2. Ejecuta después `db/migrations/001_etiquetas_eliminadas_no_cuentan.sql` (corrige que las etiquetas eliminadas
   cuenten para el avance; el backend avisa en su log si falta).
3. Copia la cadena de conexión (*Project Settings → Database → Connection string*) para `DATABASE_URL`.

## 2. EC2

1. Lanza una instancia (Ubuntu 22.04/24.04, `t3.small` o mayor). Asígnale una **IP elástica**.
2. Grupo de seguridad: entrada TCP **22** (solo tu IP), **80** y **443** (0.0.0.0/0). No abras el 8001.
3. Instala Docker y el plugin de Compose:
   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   sudo usermod -aG docker $USER   # vuelve a entrar por SSH
   ```
4. Clona los repositorios con esta estructura:
   ```
   proyecto/
     backend/   frontend/   deploy/
   ```

## 3. Cloudflare (dominio → IP)

En el DNS de `jorgeup.fun` crea **dos registros tipo A** hacia la IP elástica de la EC2:

| Tipo | Nombre | Contenido | Proxy |
|---|---|---|---|
| A | `aym-fe` | IP elástica | **Solo DNS** (nube gris) al principio |
| A | `aym-be` | IP elástica | **Solo DNS** (nube gris) al principio |

Con la nube gris Cloudflare solo resuelve el nombre y no toca las peticiones: es lo más sencillo para que Let's Encrypt
valide el dominio y para que **Cloudflare no modifique ni elimine los encabezados CORS**. Si luego activas el proxy
(nube naranja), pon *SSL/TLS → Full (strict)* y no crees reglas que cambien encabezados `Access-Control-*`.

## 4. Configuración y arranque

```bash
cd proyecto/deploy
cp .env.example .env
nano .env                # DATABASE_URL, JWT_SECRET, ADMIN_*, GOOGLE_CLIENT_ID, LETSENCRYPT_EMAIL…
chmod +x init-letsencrypt.sh
STAGING=1 ./init-letsencrypt.sh   # prueba con certificados de staging (no gasta el límite)
./init-letsencrypt.sh             # certificados reales
docker compose up -d
```

Comprueba:
- `https://aym-be.jorgeup.fun/health` → `{"ok":true}`
- `https://aym-fe.jorgeup.fun` → pantalla de inicio de sesión

## 5. Operación

```bash
docker compose ps                     # estado
docker compose logs -f backend        # logs
docker compose up -d --build          # actualizar tras un git pull
```

Los certificados se renuevan solos (certbot cada 12 h; Nginx se recarga cada 6 h). Se guardan en el volumen `certbot-conf`.

## CORS (cómo queda coordinado)

1. **Express** (`backend/src/app.js`) es el único que agrega `Access-Control-*`, y solo para los orígenes de `CORS_ORIGINS`
   (`https://aym-fe.jorgeup.fun`).
2. **Nginx** (`nginx/conf.d/default.conf`) enruta `aym-be` al backend y deja pasar las peticiones preflight `OPTIONS`
   sin responderlas ni agregar encabezados.
3. **Cloudflare** solo resuelve DNS (o, con proxy, no se configuran reglas que alteren esos encabezados).

Prueba rápida de la preflight:
```bash
curl -i -X OPTIONS https://aym-be.jorgeup.fun/api/auth/login \
  -H "Origin: https://aym-fe.jorgeup.fun" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: authorization,content-type"
# → 204 con access-control-allow-origin: https://aym-fe.jorgeup.fun
```

## Desarrollo local

```bash
docker compose -f docker-compose.dev.yml up --build
# frontend http://localhost:8080 · backend http://localhost:8001 · postgres localhost:5432
# usuario inicial: 1 / admin123
```

Este compose agrega un contenedor de **PostgreSQL con volumen persistente** (`pgdata`) y carga `schema.sql` y la
migración la primera vez. Para empezar de cero: `docker compose -f docker-compose.dev.yml down -v`.
