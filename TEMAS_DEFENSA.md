# Guía para explicar los temas del profesor

Cada tema indica **qué decir** y **dónde se ve en el proyecto**.

## 1. localStorage, sessionStorage y cookies
| | Dura | Se envía solo al servidor | Uso típico |
|---|---|---|---|
| `localStorage` | hasta que se borra | No | Preferencias que deben sobrevivir |
| `sessionStorage` | mientras vive la pestaña | No | Datos de sesión temporales |
| Cookies | según `Expires`/`Max-Age` | **Sí**, en cada petición al dominio | Sesiones del servidor (con `HttpOnly`, `Secure`, `SameSite`) |

**En el proyecto:** el JWT va en `sessionStorage` (`frontend/src/api.js`): se borra al cerrar la pestaña, como pide el
requerimiento. Ventaja: no viaja solo, no hay CSRF. Riesgo: cualquier XSS puede leerlo (por eso no se usa `dangerouslySetInnerHTML`).
Pregunta típica: *¿por qué no cookie?* → una cookie `HttpOnly` protege mejor de XSS pero exige CORS con credenciales y defensa CSRF.

## 2. Variables de entorno en frontend y backend
- **Backend:** se leen en tiempo de ejecución con `process.env` (`backend/src/config.js`); en Docker llegan por `environment:` del compose.
- **Frontend (Vite):** solo las `VITE_*`, y se **incrustan al compilar** (`import.meta.env`, `frontend/src/config.js`); por eso en el
  `Dockerfile` del frontend son `ARG` de build. Todo lo que está en el frontend es público: **jamás secretos**.
- Los secretos (`JWT_SECRET`, `DATABASE_URL`, `ADMIN_PASSWORD`) viven solo en `deploy/.env` (fuera de git; ver `.gitignore`).

## 3. Autenticación con Google
1. El botón de Google (`@react-oauth/google`, `frontend/src/pages/Login.jsx`) devuelve un **ID token** firmado por Google.
2. El frontend lo manda a `POST /api/auth/google`.
3. El backend lo **valida** con `google-auth-library` (firma, caducidad y que el `audience` sea nuestro `GOOGLE_CLIENT_ID`) — `backend/src/routes/auth.js`.
4. Verifica que el correo coincida con un empleado **activo** y entonces emite **su propio JWT**. Google solo identifica; la autorización la decide el sistema.

## 4. Tokens JWT para peticiones seguras
- Un JWT son tres partes en base64: *header.payload.firma*. La firma (HMAC con `JWT_SECRET`) evita que lo alteren; el payload **no** va cifrado.
- Contiene el id, rol, id de sesión y el inicio del turno; vence a las 8 h (`signToken`, `backend/src/middleware/auth.js`).
- El frontend lo manda en `Authorization: Bearer <token>`; `requireAuth` lo verifica y `requireRole` revisa el rol.
- Además se comprueba en la BD que el turno siga abierto: al iniciar sesión de nuevo o al desactivar al empleado, el token viejo deja de servir.
- Las contraseñas se guardan con **bcrypt** (hash con sal), nunca en claro.

## 5. CORS como mecanismo de seguridad
- Es una regla **del navegador** (política del mismo origen): una página de `aym-fe` no puede leer respuestas de `aym-be` salvo que el backend lo autorice con `Access-Control-Allow-Origin`.
- Peticiones con `Authorization` o JSON disparan una **preflight** (`OPTIONS`) antes de la real.
- **No sustituye a la autenticación**: `curl` ignora CORS. Protege a los usuarios de que otro sitio use su sesión desde el navegador.
- En el proyecto: Express (`backend/src/app.js`) solo permite `CORS_ORIGINS`; Nginx deja pasar `OPTIONS` sin tocar encabezados; Cloudflare no los modifica (`deploy/README.md`).

## 6. Vincular una IP con un dominio mediante Cloudflare
Se crea un **registro DNS tipo A** (`aym-fe` y `aym-be`) que apunta a la **IP elástica** de la EC2 (una IP fija; una IP normal cambia al reiniciar).
El DNS solo traduce nombre → IP; el puerto no va en el DNS. Dos subdominios comparten la misma IP y **Nginx distingue por `server_name`**
(encabezado `Host`). Nube gris = solo DNS; nube naranja = además pasa por el proxy de Cloudflare.

## 7. Docker vs Dokploy vs Vercel vs Heroku
| | Qué es | Tú administras |
|---|---|---|
| **Docker** | Motor de contenedores: empaqueta la app con sus dependencias | El servidor, la red, los certificados (este proyecto) |
| **Dokploy** | Panel autoalojado (tipo PaaS) que corre sobre Docker en tu propio servidor | El servidor; el panel automatiza despliegues y SSL |
| **Vercel** | PaaS gestionado, ideal para frontends y funciones serverless | Casi nada; no corre contenedores persistentes ni un Express clásico |
| **Heroku** | PaaS gestionado con *dynos* y *buildpacks*, soporta backends | Casi nada; más caro y menos control |

## 8. docker-compose.yml y Dockerfile
- **Dockerfile** = receta para construir **una imagen** (`FROM`, `COPY`, `RUN npm install`, `CMD`). Ver `backend/Dockerfile` y `frontend/Dockerfile` (multi-etapa: compila con Node y sirve con Nginx).
- **docker-compose.yml** = describe **varios contenedores juntos**: qué imagen o `build` usa cada uno, variables, puertos, redes y volúmenes (`deploy/docker-compose.yml`). La interacción: compose llama al Dockerfile mediante `build:` y le pasa los `args`.
- **Volumen**: almacenamiento que vive fuera del contenedor; sobrevive a recrearlo. Aquí `certbot-conf` (certificados) y `pgdata` (Postgres local).
- **Puertos**: `ports: "443:443"` publica un puerto del contenedor hacia el exterior. `expose`/sin `ports` = solo accesible dentro de la red de Docker. Solo Nginx publica (80/443); el backend queda en `backend:8001`.
- **Redes**: los servicios de una misma red se alcanzan por **nombre de servicio** (`proxy_pass http://backend:8001`).

### Cinco contenedores (frontend, backend, PostgreSQL, Nginx, Let's Encrypt)
El compose de producción ya trae cuatro (la BD es externa). Para cinco, se agrega el servicio de base de datos con su volumen y se apunta el backend a él:

```yaml
  postgres:
    image: postgres:17
    environment: { POSTGRES_USER: bic, POSTGRES_PASSWORD: bic, POSTGRES_DB: bic }
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ../db:/schema:ro
      - ../db/dev-init:/docker-entrypoint-initdb.d:ro
    networks: [web]
  # en backend:  DATABASE_URL: postgresql://bic:bic@postgres:5432/bic   DATABASE_SSL: "false"
  # y en volumes:  pgdata:
```
`deploy/docker-compose.dev.yml` es esa idea para desarrollo local (sin Nginx/certbot).
