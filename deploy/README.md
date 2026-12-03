# Despliegue — AWS EC2 + Docker Compose + Cloudflare

```
git push (master)
   │
   ▼
GitHub Actions ── construye imágenes ──► ghcr.io (GitHub Container Registry)
   │
   └─ SSH ──► EC2 13.185.122.84  (deploy/remote-deploy.sh)
                 │  instala Docker y swap (1ª vez), pide certificados (1ª vez),
                 │  docker compose pull && up -d
                 ▼
   ┌────────────────────────────┐
   │ Nginx (80/443)             │ ← único que publica puertos
   │  aym-fe → frontend:80      │
   │  aym-be → backend:8001     │
   └──────┬───────────────┬─────┘
       frontend        backend ──SSL──► PostgreSQL en Supabase
       certbot (renueva certificados)
```

Cuatro contenedores en producción: **frontend, backend, nginx, certbot**. La base de datos NO está en la EC2.
Las imágenes se construyen en GitHub, no en la EC2: una t3.micro (1 GB de RAM) se queda corta para compilar el frontend.

## Preparación (una sola vez)

### 1. Supabase
1. En el **SQL Editor** ejecuta `db/schema.sql`.
2. La migración `db/migrations/001_…sql` **ya no hace falta correrla a mano**: el backend la aplica solo al arrancar
   (si falta). Si el esquema no existe, el backend se detiene con el mensaje «Ejecuta primero db/schema.sql».
3. Copia la cadena de conexión del **Session pooler** (*Connect → Session pooler*, puerto 5432). No uses la
   *Direct connection*: solo funciona por IPv6 y la EC2 no tiene IPv6.

### 2. EC2
- IP elástica: `13.185.122.84` (us-east-2).
- Grupo de seguridad, reglas de entrada: **22** (SSH), **80** y **443** abiertos a `0.0.0.0/0`.
  El 22 debe estar abierto porque GitHub Actions entra desde IPs que cambian; la entrada solo es posible con tu `.pem`.
- No hay que instalar nada: el primer despliegue instala Docker y crea 2 GB de swap.

### 3. Cloudflare
En el DNS de `jorgeup.fun`, dos registros **A** hacia la IP elástica:

| Tipo | Nombre | Contenido |
|---|---|---|
| A | `aym-fe` | `13.185.122.84` |
| A | `aym-be` | `13.185.122.84` |

Funciona con el proxy apagado (nube gris) o encendido (nube naranja):
- **Nube gris:** `nslookup` muestra `13.185.122.84`. Es lo más simple y el despliegue verifica que apunte a la EC2.
- **Nube naranja:** `nslookup` muestra IPs de Cloudflare (104.21.x.x, 172.67.x.x) porque oculta la IP real; es normal.
  El despliegue lo detecta y no puede verificar la IP. Nginx atiende el reto de Let's Encrypt en 80 y 443, y en modo
  SSL *Flexible* no redirige (evita el bucle de redirecciones). Lo recomendable es el modo **Full** o **Full (strict)**.
  Cloudflare no altera los encabezados CORS que manda el backend.

### 4. Secrets de GitHub
En el repositorio: *Settings → Secrets and variables → Actions → New repository secret*.

| Secret | Valor |
|---|---|
| `EC2_HOST` | `13.185.122.84` |
| `EC2_USER` | `ubuntu` (AMI Ubuntu) o `ec2-user` (Amazon Linux) |
| `EC2_SSH_KEY` | Contenido completo del `.pem` (desde `-----BEGIN` hasta `-----END … KEY-----`) |
| `DATABASE_URL` | Cadena del Session pooler de Supabase, con tu contraseña puesta |
| `JWT_SECRET` | Texto aleatorio largo (ver abajo) |
| `ADMIN_NUMERO` | Número de empleado del administrador inicial, p. ej. `1` |
| `ADMIN_PASSWORD` | Su contraseña inicial (cámbiala luego en Empleados) |
| `LETSENCRYPT_EMAIL` | Tu correo (avisos de caducidad de certificados) |
| `GOOGLE_CLIENT_ID` | *Opcional.* ID de cliente OAuth; sin él no aparece el botón de Google |

Generar `JWT_SECRET` en PowerShell:
```powershell
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```
Evita comillas simples (`'`) dentro de los valores.

## Desplegar

Haz `git push` a `master` (o en GitHub: *Actions → Desplegar en AWS EC2 → Run workflow*). El workflow
`.github/workflows/deploy.yml`:

1. Construye las imágenes del backend y del frontend y las sube a `ghcr.io/0280549/proyecto-final-*`.
2. Genera `deploy/.env` con los Secrets y copia la carpeta `deploy/` a `~/bic/deploy` en la EC2.
3. Ejecuta `remote-deploy.sh` en la EC2: Docker y swap (1ª vez) → `docker compose pull` → certificados de Let's Encrypt
   (1ª vez) → `docker compose up -d` → espera a que el backend responda.
4. Comprueba `https://aym-be.jorgeup.fun/health` y `https://aym-fe.jorgeup.fun`.

El primer despliegue tarda unos 5–8 minutos; los siguientes, 2–3.

## Operación en la EC2

```bash
ssh -i tu-llave.pem ubuntu@13.185.122.84
cd ~/bic/deploy
docker compose ps                  # estado (usa "sudo docker" si aún no reconectaste tras el 1er despliegue)
docker compose logs -f backend     # logs
```

Los certificados se renuevan solos (certbot cada 12 h; Nginx se recarga cada 6 h).

## CORS (cómo queda coordinado)

1. **Express** (`backend/src/app.js`) es el único que agrega `Access-Control-*`, solo para `https://aym-fe.jorgeup.fun`.
2. **Nginx** (`nginx/conf.d/default.conf`) enruta `aym-be` al backend y deja pasar las preflight `OPTIONS` sin tocarlas.
3. **Cloudflare** solo resuelve DNS (nube gris).

```bash
curl -i -X OPTIONS https://aym-be.jorgeup.fun/api/auth/login \
  -H "Origin: https://aym-fe.jorgeup.fun" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: authorization,content-type"
# → 204 con access-control-allow-origin: https://aym-fe.jorgeup.fun
```

## Problemas comunes

| Síntoma en Actions | Causa |
|---|---|
| «Faltan estos Secrets» | Falta algún Secret de la tabla |
| `Permission denied (publickey)` | `EC2_USER` o `EC2_SSH_KEY` incorrectos |
| `Connection timed out` en SSH | El puerto 22 no está abierto en el grupo de seguridad |
| «aym-… no existe en el DNS» | Faltan los registros A en Cloudflare |
| Error de Let's Encrypt con nube naranja | Pide al dueño del dominio desactivar *Always Use HTTPS* o poner la nube gris mientras se emite el certificado |
| `ERR_TOO_MANY_REDIRECTS` | Modo SSL de Cloudflare raro; usar *Full* |
| «Ejecuta primero db/schema.sql» | La BD de Supabase está vacía |
| El backend no responde / `ENETUNREACH` | `DATABASE_URL` es la Direct connection (IPv6); usa la del Session pooler |

## Desarrollo local

```bash
docker compose -f docker-compose.dev.yml up --build
# frontend http://localhost:8080 · backend http://localhost:8001 · usuario 1 / admin123
```
