# Empresa BIC — Control de etiquetas

Sistema web para generar, guardar e imprimir la etiqueta de producción de cada caja de lapiceras, y para administrar
pedidos, empleados y el registro de etiquetas.

| | |
|---|---|
| **Aplicación** | https://aym-fe.jorgeup.fun |
| **API** | https://aym-be.jorgeup.fun (estado: `/health`) |
| **Repositorio** | `0280549/Proyecto-final` (rama `master`) |
| **Tecnologías** | React + Vite + Material UI · Node.js + Express · PostgreSQL (Supabase) · Docker · Nginx · Let's Encrypt · GitHub Actions · AWS EC2 · Cloudflare |

Este README tiene dos partes:

- **[Parte 1 — Cómo usar el programa](#parte-1--cómo-usar-el-programa)**: el tutorial para operadores y administradores.
- **[Parte 2 — Cómo se construye](#parte-2--cómo-se-construye)**: la arquitectura, cómo correrlo en tu computadora y cómo
  desplegarlo en producción.

---

## Índice

**Parte 1 — Cómo usar el programa**
1. [Conceptos básicos](#1-conceptos-básicos)
2. [Iniciar y cerrar sesión](#2-iniciar-y-cerrar-sesión)
3. [Administrador: primer uso](#3-administrador-primer-uso)
4. [Administrador: pedidos](#4-administrador-pedidos)
5. [Administrador: empleados](#5-administrador-empleados)
6. [Administrador: etiquetas](#6-administrador-etiquetas)
7. [Operador: generar e imprimir etiquetas](#7-operador-generar-e-imprimir-etiquetas)
8. [Operador: reimpresiones y reporte del turno](#8-operador-reimpresiones-y-reporte-del-turno)
9. [Cómo usar los filtros de las tablas](#9-cómo-usar-los-filtros-de-las-tablas)
10. [Mensajes frecuentes](#10-mensajes-frecuentes)

**Parte 2 — Cómo se construye**

11. [Arquitectura](#11-arquitectura)
12. [Estructura del repositorio](#12-estructura-del-repositorio)
13. [Base de datos](#13-base-de-datos)
14. [Backend](#14-backend)
15. [Frontend](#15-frontend)
16. [Correr el proyecto en tu computadora](#16-correr-el-proyecto-en-tu-computadora)
17. [Pruebas](#17-pruebas)
18. [Configurar el login con Google](#18-configurar-el-login-con-google)
19. [Desplegar en producción](#19-desplegar-en-producción)
20. [Operación y solución de problemas](#20-operación-y-solución-de-problemas)
21. [Notas de diseño](#21-notas-de-diseño)

---

# Parte 1 — Cómo usar el programa

## 1. Conceptos básicos

**Dos roles.** Cada usuario es **operador** o **administrador**, y cada uno ve solo sus pantallas:

| Rol | Pantallas |
|---|---|
| Operador | Generar etiqueta · Reimpresiones |
| Administrador | Pedidos · Empleados · Etiquetas |

**Cajas de 50 piezas.** Cada pedido se reparte en cajas de 50 piezas, y la última caja lleva el sobrante. Por ejemplo,
un pedido de **120 piezas** da **3 cajas: 50, 50 y 20**. El sistema asigna solo el número de caja y las piezas; nadie
los escribe a mano.

**Estatus del pedido.** Cambia solo, según cuántas cajas tienen etiqueta:

| Estatus | Significa |
|---|---|
| `no iniciada` | Todavía no tiene etiquetas |
| `progreso` | Tiene algunas cajas etiquetadas (se muestra el porcentaje) |
| `terminado` | Todas sus cajas tienen etiqueta |

**Turno.** Tu turno empieza al iniciar sesión y termina al cerrar sesión o al volver a iniciar sesión, en cualquier
equipo. El operador solo ve en Reimpresiones las etiquetas de su turno actual. El administrador ve todas.

## 2. Iniciar y cerrar sesión

### Con número de empleado
1. Abre https://aym-fe.jorgeup.fun.
2. En **Usuario** escribe tu **número de empleado** y en **Contraseña** tu contraseña.
3. Pulsa **INICIAR SESIÓN**. Entras directo a tu primera pantalla: **Generar etiqueta** si eres operador, **Pedidos**
   si eres administrador.

### Con Google
1. Pulsa **Iniciar sesión con Google** y elige tu cuenta.
2. Solo funciona si el administrador registró ese Gmail en tu ficha de empleado (campo **Correo de Google**) y si tu
   empleado está activo.

### Cerrar sesión
Pulsa **Cerrar sesión** al final del menú lateral. Eso **cierra tu turno**.

> Si cierras la pestaña sin cerrar sesión, tu turno sigue abierto hasta que vence (8 horas) o hasta que vuelvas a iniciar
> sesión. Al iniciar sesión de nuevo empieza un turno nuevo, y las etiquetas del turno anterior ya no aparecen en tu lista
> de Reimpresiones, aunque sí en el reporte de ese turno y en la vista del administrador.

> El menú lateral se oculta o muestra con el botón ☰ de la barra azul.

## 3. Administrador: primer uso

La primera vez que se instala el sistema existe un **administrador inicial**. Su número y contraseña se definen en las
variables `ADMIN_NUMERO` y `ADMIN_PASSWORD` del despliegue; en local son `1` / `admin123`.

Haz esto en orden:

1. **Inicia sesión** con el administrador inicial.
2. **Cambia su contraseña** en **Empleados → editar** (lápiz) → **Nueva contraseña** → **Guardar**.
3. **Importa los pedidos** en **Pedidos → IMPORTAR PEDIDOS (CSV)**. Ver la [sección 4](#4-administrador-pedidos).
4. **Crea a los operadores** en **Empleados → AGREGAR EMPLEADO**. Ver la [sección 5](#5-administrador-empleados).
5. Entrégale a cada operador su número de empleado y su contraseña.

## 4. Administrador: pedidos

### Formato del CSV
El archivo debe tener **exactamente estas cinco columnas** en el encabezado (el orden no importa):

```csv
id_pedido,id_cliente,cliente,producto,cantidad
1,1,Papelería El Lápiz,Azul,150
2,2,Oficinas Ramírez SA,Rojo,400
3,3,Colegio Monteverde,Negro,750
```

| Columna | Regla |
|---|---|
| `id_pedido` | Entero mayor que cero; es el número del pedido |
| `id_cliente` | Entero mayor que cero |
| `cliente` | Nombre del cliente (obligatorio) |
| `producto` | Nombre del producto. `Azul`, `azul` y `azul ` cuentan como el mismo |
| `cantidad` | Piezas; entero mayor que cero |

### Importar
1. Ve a **Pedidos** y pulsa **IMPORTAR PEDIDOS (CSV)**.
2. Elige el archivo.
3. Revisa el **Resumen de la importación**:
   - **importados**: pedidos nuevos que se guardaron;
   - **omitidos**: pedidos cuyo `id_pedido` ya existía, o que venían repetidos en el mismo archivo. No se duplican;
   - **con error**: filas inválidas, con su **número de fila** y el motivo (por ejemplo, "cantidad debe ser un entero mayor
     que cero").
4. Pulsa **Cerrar**.

Puedes importar el mismo archivo varias veces: lo que ya existe se omite.

### Ver el avance
La tabla de pedidos muestra, por pedido: cantidad, producto, cliente, fecha, **estatus** (con su porcentaje) y el
**avance** en cajas, por ejemplo "5 de 8 cajas".

### Eliminar un pedido
La papelera 🗑 solo se activa si el pedido está **no iniciada** y **nunca ha tenido etiquetas**. Pulsa la papelera y
confirma. Si está desactivada, pasa el cursor sobre ella para ver por qué.

## 5. Administrador: empleados

### Agregar
1. **Empleados → AGREGAR EMPLEADO**.
2. Llena el formulario:
   - **Número de empleado**: será su usuario para entrar; no se puede repetir.
   - **Nombre** y **Apellido**.
   - **Turno**: Matutino, Vespertino o Nocturno.
   - **Rol**: Operador o Administrador.
   - **Correo de Google** (opcional): solo si va a entrar con Google.
   - **Contraseña**: mínimo 6 caracteres.
3. Pulsa **Guardar**.

### Editar
Pulsa el lápiz ✏ del empleado y cambia lo que necesites. Deja **Nueva contraseña** vacía para conservar la actual.

### Desactivar o activar
Pulsa el icono de persona tachada y confirma. El empleado desactivado:
- ya no puede iniciar sesión;
- pierde su turno abierto en ese momento;
- **conserva** todas sus etiquetas y su historial. Los empleados nunca se borran.

Para reactivarlo, pulsa el icono de persona.

> El sistema no te deja desactivarte a ti mismo ni quitarte el rol de administrador, y tampoco deja al sistema sin ningún
> administrador activo.

## 6. Administrador: etiquetas

Muestra **todas** las etiquetas de todos los operadores: ID, pedido, cliente, producto, caja, piezas, fecha y empleado.

| Acción | Cómo |
|---|---|
| **Ver** | 👁 abre la etiqueta en PDF |
| **Imprimir** | 🖨 abre el cuadro de impresión (queda registrado en la bitácora) |
| **Editar** | ✏ cambia la etiqueta a otro pedido (ver [sección 8](#editar-una-etiqueta)) |
| **Descargar en Excel** | **DESCARGAR LISTA EN EXCEL** descarga la lista **con el filtro y orden que tengas puestos** |

El administrador **no** puede eliminar etiquetas; eso solo lo hace el operador que la generó, en su turno.

## 7. Operador: generar e imprimir etiquetas

1. Entra a **Generar etiqueta**.
2. En **Cliente** elige el cliente. Solo aparecen los que tienen pedidos pendientes.
3. En **Pedido** elige el pedido. Cada opción muestra sus piezas y cajas, por ejemplo "Pedido 2 — 400 piezas (8 cajas)".
4. Se llenan solos:
   - **Producto**: el del pedido;
   - **Caja**: la siguiente caja libre;
   - **Piezas**: 50, o el sobrante si es la última caja.
5. Abajo aparece la **vista previa**: es el PDF real de la etiqueta, de 430 × 300 px.
6. Pulsa **GUARDAR E IMPRIMIR**:
   - la etiqueta se guarda;
   - se abre el cuadro de impresión del navegador;
   - la pantalla prepara la **siguiente caja** del mismo pedido.
7. Repite el paso 6 por cada caja. Cuando el pedido se completa, aparece "El pedido … ya tiene todas sus etiquetas
   (terminado)" y la selección se limpia.

**Consejos de impresión (Chrome):** elige la impresora de etiquetas, pon **Márgenes: Ninguno** y **Escala: Ajustar al
área de impresión**. Si el navegador bloquea la impresión, la etiqueta se abre en una pestaña nueva para imprimirla
desde ahí.

> Si dos operadores trabajan el mismo pedido al mismo tiempo, el sistema nunca les da la misma caja: el segundo recibe
> la siguiente libre. Si la caja de tu vista previa ya la ocupó otro, verás un aviso y la vista previa se actualiza.

## 8. Operador: reimpresiones y reporte del turno

**Reimpresiones** muestra solo las etiquetas que **tú** generaste **en tu turno actual**.

| Acción | Qué hace |
|---|---|
| 🖨 **Reimprimir** | Vuelve a imprimir la etiqueta (queda en la bitácora) |
| 👁 **Ver** | Abre el PDF |
| ✏ **Editar** | Cambia la etiqueta a otro pedido |
| 🗑 **Eliminar** | Elimina la etiqueta y libera su número de caja |

### Editar una etiqueta
Úsalo cuando se etiquetó una caja para el pedido equivocado.
1. Pulsa ✏ y elige el **pedido nuevo**.
2. El cuadro te avisa qué **cliente** y **producto** tomará la etiqueta.
3. Pulsa **Guardar**. La etiqueta recibe la **siguiente caja libre** del pedido nuevo y sus piezas se recalculan.
4. Si el pedido nuevo ya tiene todas sus etiquetas, el cambio se rechaza.

### Eliminar una etiqueta
Pulsa 🗑 y confirma. La etiqueta deja de mostrarse y de contar para el avance, y su número de caja queda libre: la
siguiente etiqueta de ese pedido lo vuelve a usar. El registro se conserva en la base de datos y en la bitácora.

### Reporte del turno
Pulsa **DESCARGAR REPORTE DEL TURNO**. Descarga un Excel con dos hojas:
- **Etiquetas del turno**: las que generaste desde que iniciaste sesión;
- **Avance de pedidos**: el porcentaje de avance de los pedidos en los que trabajaste.

## 9. Cómo usar los filtros de las tablas

Todas las tablas tienen el mismo control de filtros, arriba a la derecha:

1. **Columna**: en qué columna buscar, por ejemplo Cliente.
2. **Operador**: `contiene`, `es igual a`, `empieza con`, `termina con`, y en números o fechas también `mayor que` y
   `menor que`.
3. **Valor**: lo que buscas. El filtro se aplica solo al dejar de escribir.

Además:
- Haz clic en el **título de una columna** para ordenar; un segundo clic invierte el orden.
- Abajo eliges **Filas por página** (5, 10, 25 o 50) y cambias de página.

## 10. Mensajes frecuentes

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| Número de empleado o contraseña incorrectos | Datos mal escritos | Revisa el número y la contraseña |
| El empleado está inactivo | El administrador lo desactivó | Pedir que lo reactiven |
| Ese correo no corresponde a un empleado activo | El Gmail no está registrado | Pedir al administrador que lo agregue en Empleados |
| Tu sesión terminó. Inicia sesión de nuevo. | Venció el turno (8 h) o se inició sesión en otro lado | Volver a entrar |
| Ya se generaron todas las etiquetas de este pedido | El pedido está completo | Elegir otro pedido |
| El pedido nuevo ya tiene todas sus etiquetas | Al editar, el pedido destino está completo | Elegir otro pedido |
| Solo se pueden eliminar pedidos no iniciados | El pedido ya tiene etiquetas | No se puede eliminar |
| No se pudo conectar con el servidor | Sin internet o servidor caído | Revisar conexión; ver [sección 20](#20-operación-y-solución-de-problemas) |

---

# Parte 2 — Cómo se construye

## 11. Arquitectura

```
                       ┌──────────────────── AWS EC2 (Docker Compose) ────────────────────┐
 Navegador ──HTTPS──► Cloudflare ──► │  Nginx :80/:443 (HTTPS, enruta por subdominio)                  │
 (JWT en               (DNS + proxy) │     ├─ aym-fe.jorgeup.fun ──► frontend (React compilado)        │
  sessionStorage)                    │     └─ aym-be.jorgeup.fun ──► backend (Express :8001) ──SSL──────┼──► Supabase
                                     │  Certbot (renueva certificados de Let's Encrypt cada 12 h)      │    (PostgreSQL)
                                     └──────────────────────────────────────────────────────────────────┘
                                                        ▲
 git push (master) ──► GitHub Actions ──► ghcr.io ──────┘  SSH: docker compose pull && up -d
```

- **Cuatro contenedores en producción**: `nginx`, `frontend`, `backend` y `certbot`. Solo Nginx publica puertos.
- **La base de datos es externa** (Supabase); no vive en la EC2.
- **Despliegue automático**: cada `git push` a `master` construye las imágenes en GitHub y actualiza la EC2.

| Pieza | Tecnología |
|---|---|
| Frontend | React 18, Vite 5, Material UI 5, React Router 6, `@react-oauth/google` |
| Backend | Node.js 20, Express 4, `pg`, `jsonwebtoken`, `bcryptjs`, `google-auth-library`, `pdfkit`, `exceljs`, `csv-parse`, `multer` |
| Base de datos | PostgreSQL en Supabase |
| Infraestructura | Docker, Docker Compose, Nginx 1.27, Certbot, AWS EC2 (Ubuntu), Cloudflare |
| CI/CD | GitHub Actions + GitHub Container Registry (ghcr.io) |

## 12. Estructura del repositorio

```
Proyecto-final/
├── .github/workflows/deploy.yml     CI/CD: construye imágenes y despliega a la EC2
├── backend/
│   ├── src/
│   │   ├── server.js                Arranque: valida config, migración, admin inicial
│   │   ├── app.js                   Express, CORS, rutas y manejo de errores
│   │   ├── config.js · db.js        Variables de entorno · pool de PostgreSQL
│   │   ├── seed.js                  Administrador inicial y migración automática
│   │   ├── middleware/auth.js       requireAuth (JWT + turno) y requireRole
│   │   ├── routes/                  auth, catalogo, etiquetas, pedidos, empleados, reportes
│   │   ├── services/                Lógica de cajas (etiquetas.js) y PDF (etiquetaPdf.js)
│   │   ├── utils/                   Filtros/paginación, Excel, formatos, errores HTTP
│   │   └── migrations/              Copia de la migración 001 que aplica el backend
│   ├── test/integration.test.js     14 pruebas de integración
│   ├── Dockerfile · .env.example · README.md
├── frontend/
│   ├── src/
│   │   ├── main.jsx · App.jsx       Arranque, tema y rutas por rol
│   │   ├── api.js · auth.jsx        Cliente HTTP con token · contexto de sesión
│   │   ├── printPdf.js              Impresión del PDF
│   │   ├── components/              Layout, DataTable (filtros), Dialogs
│   │   └── pages/                   Login, GenerarEtiqueta, Reimpresiones, Pedidos, Empleados, Etiquetas
│   ├── nginx.conf · Dockerfile · .env.example · README.md
├── deploy/
│   ├── docker-compose.yml           Producción (4 contenedores)
│   ├── docker-compose.dev.yml       Desarrollo local (con PostgreSQL)
│   ├── nginx/conf.d/default.conf    Proxy inverso y HTTPS
│   ├── remote-deploy.sh             Lo que corre en la EC2 en cada despliegue
│   ├── init-letsencrypt.sh          Primera emisión de certificados
│   └── .env.example · README.md
├── db/
│   ├── schema.sql                   Esquema (fuente de verdad, sin modificar)
│   ├── schema_supabase.sql          El mismo esquema, apto para el editor SQL de Supabase
│   ├── migrations/001_…sql          Las etiquetas eliminadas no cuentan
│   └── dev-init/00-init.sql         Carga el esquema en el PostgreSQL local
├── README.md                        Este archivo
└── TEMAS_DEFENSA.md                 Guía de los temas del curso
```

## 13. Base de datos

| Tabla o vista | Para qué |
|---|---|
| `empleado` | Número, nombre, turno, rol, hash de contraseña, correo de Google, activo |
| `sesion` | Turnos: inicio y fin de cada sesión |
| `cliente` · `producto` | Catálogos que llegan con el CSV |
| `pedido` | Cantidad, piezas por caja, número de cajas y estatus |
| `etiqueta` | Una por caja: pedido, caja, piezas, fecha, empleado, `eliminada` |
| `bitacora_etiqueta` | Reimprimir, editar y eliminar, con empleado y fecha |
| `pedido_avance` (vista) | Cajas totales, etiquetas hechas y porcentaje |

- **Triggers:** `validar_etiqueta()` impide pasar del número de cajas o de 50 piezas por caja, y `actualizar_estatus()`
  recalcula el estatus cada vez que cambia una etiqueta.
- **RLS activado:** la API pública de Supabase no expone las tablas; el backend entra con el usuario de la base.
- **Migración 001:** en `schema.sql`, las funciones y la vista contaban también las etiquetas eliminadas. La migración
  agrega el filtro `eliminada = false` y hace que el trigger reaccione al borrado lógico. **El backend la aplica solo al
  arrancar** si falta; si la base no tiene las tablas, se detiene con el mensaje «Ejecuta primero db/schema.sql».

## 14. Backend

### Arranque (`src/server.js`)
1. Valida que existan `DATABASE_URL`, `JWT_SECRET` y `CORS_ORIGINS`.
2. Comprueba que existan las tablas y aplica la migración 001 si falta.
3. Crea el administrador inicial (`ADMIN_NUMERO` / `ADMIN_PASSWORD`) si no existe.
4. Escucha en el puerto `8001`.

### Cómo se valida el inicio de sesión
1. `POST /api/auth/login` recibe el número y la contraseña.
2. Busca al empleado y compara la contraseña con **bcrypt**. Si el empleado no existe, compara contra un hash de relleno
   para que la respuesta tarde lo mismo.
3. Revisa que esté **activo**.
4. **Abre el turno**: cierra cualquier sesión abierta anterior e inserta una nueva en `sesion`.
5. Firma un **JWT de 8 h** con el id, rol, id de sesión e inicio del turno, y lo devuelve.

Con Google (`POST /api/auth/google`), el backend primero valida el token de Google con `google-auth-library` (firma,
vigencia, que sea para nuestro Client ID, correo verificado). Después busca un empleado activo con ese correo y sigue
igual desde el paso 4.

### Cómo se protege cada ruta
El frontend manda `Authorization: Bearer <token>` en cada petición. Antes de cada ruta corren dos middlewares
(`src/middleware/auth.js`):

```js
router.use(requireAuth, requireRole('administrador'));
```

- **`requireAuth`** verifica la firma y la vigencia del JWT y además confirma en la base que **la sesión siga abierta y el
  empleado siga activo**. Si todo está bien, deja los datos en `req.user`; si no, responde **401**.
- **`requireRole`** revisa que el rol tenga permiso; si no, responde **403**.

### Endpoints

Todos van bajo `/api`; salvo el login, todos exigen token.

| Método y ruta | Rol | Qué hace |
|---|---|---|
| `POST /auth/login` · `POST /auth/google` | — | Inician sesión y abren el turno |
| `GET /auth/me` · `POST /auth/logout` | Ambos | Datos del usuario · cierra el turno |
| `GET /catalogo/clientes` · `GET /catalogo/pedidos` | Ambos | Listas desplegables |
| `GET /etiquetas/preview?pedido=` | Operador | PDF de la siguiente etiqueta (no guarda) |
| `POST /etiquetas` | Operador | Guarda la siguiente etiqueta del pedido |
| `GET /etiquetas` | Ambos | Operador: las suyas del turno · Admin: todas |
| `GET /etiquetas/:id/pdf` | Ambos | La etiqueta en PDF |
| `PATCH /etiquetas/:id` | Ambos | Cambia el pedido de la etiqueta |
| `POST /etiquetas/:id/reimprimir` | Ambos | Registra la reimpresión |
| `DELETE /etiquetas/:id` | Operador | Borrado lógico (solo sus etiquetas del turno) |
| `GET /etiquetas/export` | Admin | Lista en Excel |
| `GET /reportes/turno` | Operador | Reporte del turno en Excel |
| `GET /pedidos` · `POST /pedidos/importar` · `DELETE /pedidos/:n` | Admin | Lista con avance · importar CSV · eliminar |
| `GET` · `POST` · `PATCH /empleados` | Admin | Alta, edición y desactivación |
| `GET /health` | — | Comprueba la conexión a la base |

Las listas aceptan `page`, `pageSize`, `sort`, `order`, `column`, `operator` y `value`. Columnas y operadores se validan
contra listas blancas y los valores van como parámetros, así que no hay inyección SQL.

### Cómo se evita repetir una caja
Generar, editar y eliminar ocurren en una **transacción** que primero bloquea el pedido con `SELECT … FOR UPDATE`. Si dos
operadores trabajan el mismo pedido, el segundo espera y recibe la siguiente caja libre. Al editar se bloquean los dos
pedidos en orden ascendente para evitar interbloqueos. El índice único `(pedido, caja)` y los triggers son la última
barrera.

### Otras piezas
- **PDF** (`services/etiquetaPdf.js`, `pdfkit`): 430 × 300 puntos con el diseño del prototipo.
- **Excel** (`utils/excel.js`, `exceljs`): encabezado con formato, filtros y fechas en hora de México.
- **CSV** (`routes/pedidos.js`, `csv-parse`): un *savepoint* por fila, para que una fila mala no tumbe a las demás.

## 15. Frontend

- **Rutas por rol** (`src/App.jsx`): `/generar` y `/reimpresiones` para el operador; `/pedidos`, `/empleados` y
  `/etiquetas` para el administrador. Una ruta de otro rol te regresa a la tuya.
- **Sesión** (`src/api.js`, `src/auth.jsx`): el JWT se guarda en `sessionStorage` y viaja en cada petición. Si el
  servidor responde 401, se borra y se vuelve al login.
- **Tabla reutilizable** (`components/DataTable.jsx`): filtro, orden y paginación resueltos en el servidor.
- **Impresión** (`src/printPdf.js`): carga el PDF en un iframe fuera de pantalla y llama a `print()`.
- **Diseño:** sigue el prototipo de Figma, con la barra azul «Empresa BIC control de etiquetas» y el menú lateral con el
  nombre y el rol del usuario.

## 16. Correr el proyecto en tu computadora

### Opción A — Con Docker (recomendada)

**Requisitos:** Docker Desktop abierto.

```bash
cd deploy
docker compose -f docker-compose.dev.yml up --build
```

La primera vez tarda unos minutos. Cuando la consola muestre `API escuchando en el puerto 8001`:

| Servicio | Dirección |
|---|---|
| Aplicación | http://localhost:8080 |
| API | http://localhost:8001/health |
| PostgreSQL | `localhost:5432` (usuario `bic`, contraseña `bic`, base `bic`) |

Entra con el empleado **`1`** y la contraseña **`admin123`**.

Este modo levanta su propio PostgreSQL, con volumen persistente, y carga `schema.sql` y la migración la primera vez. No
necesita Supabase ni Google.

```bash
# Apagar (Ctrl+C) o, en otra terminal:
docker compose -f docker-compose.dev.yml down
# Apagar y borrar los datos para empezar de cero:
docker compose -f docker-compose.dev.yml down -v
```

### Opción B — Sin Docker (Node.js)

**Requisitos:** Node.js 20 o superior y una base PostgreSQL con `db/schema.sql` cargado. Puede ser Supabase, o solo el
contenedor de la opción A: `docker compose -f deploy/docker-compose.dev.yml up -d postgres`.

**Backend:**
```bash
cd backend
cp .env.example .env      # edita los valores (tabla de abajo)
npm install
npm run dev               # http://localhost:8001
```

**Frontend** (en otra terminal):
```bash
cd frontend
cp .env.example .env      # VITE_API_URL=http://localhost:8001
npm install
npm run dev               # http://localhost:5173
```

### Variables de entorno

**Backend** (`backend/.env`):

| Variable | Ejemplo | Para qué |
|---|---|---|
| `PORT` | `8001` | Puerto de la API |
| `DATABASE_URL` | `postgresql://bic:bic@localhost:5432/bic` | Conexión a PostgreSQL |
| `DATABASE_SSL` | `false` en local · `true` en Supabase | Conexión con SSL |
| `JWT_SECRET` | texto largo aleatorio | Firma de los tokens |
| `JWT_EXPIRES_IN` | `8h` | Vigencia del token |
| `CORS_ORIGINS` | `http://localhost:5173` | Orígenes permitidos, separados por coma |
| `GOOGLE_CLIENT_ID` | `…apps.googleusercontent.com` | Login con Google (opcional) |
| `ADMIN_NUMERO` · `ADMIN_PASSWORD` | `1` · `admin123` | Administrador inicial |
| `APP_TIMEZONE` | `America/Mexico_City` | Zona horaria de los Excel |

**Frontend** (`frontend/.env`). Vite las incrusta **al compilar**; nunca pongas secretos aquí:

| Variable | Ejemplo |
|---|---|
| `VITE_API_URL` | `http://localhost:8001` |
| `VITE_GOOGLE_CLIENT_ID` | vacío = sin botón de Google |

Para generar un `JWT_SECRET` en PowerShell:
```powershell
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

## 17. Pruebas

El backend tiene **14 pruebas de integración** contra un PostgreSQL real: login, importación, cajas 50/50/20,
concurrencia, permisos, borrado lógico, edición, filtros, Excel, turnos, CORS y migración automática.

```bash
cd backend
TEST_DATABASE_URL=postgresql://bic:bic@localhost:5432/bic npm test
```

> Las pruebas **borran los datos** de las tablas: úsalas solo con una base de pruebas, nunca con la de producción.

## 18. Configurar el login con Google

1. En [Google Cloud Console](https://console.cloud.google.com) crea un proyecto.
2. Configura la **pantalla de consentimiento de OAuth**: público **Externo** y tu correo de contacto. Agrega como
   **usuarios de prueba** los correos que van a entrar, o publica la app.
3. Crea un **ID de cliente de OAuth** de tipo **Aplicación web** con estos **orígenes autorizados de JavaScript**:
   ```
   https://aym-fe.jorgeup.fun
   http://localhost:5173
   http://localhost:8080
   ```
   No hace falta ningún URI de redireccionamiento.
4. Copia el **ID de cliente** a `GOOGLE_CLIENT_ID` (backend) y a `VITE_GOOGLE_CLIENT_ID` (frontend). En producción va como
   el Secret `GOOGLE_CLIENT_ID`.
5. En **Empleados**, registra el Gmail de cada persona en **Correo de Google**.

## 19. Desplegar en producción

### Una sola vez: preparación

**1. Supabase**
- Ejecuta `db/schema_supabase.sql` en el **SQL Editor** (o `db/schema.sql` si tu herramienta lo acepta).
- Copia la cadena del **Session pooler** (*Connect → Session pooler*, puerto 5432) y pon la contraseña de la base en lugar
  de `[YOUR-PASSWORD]`. No uses la *Direct connection*: solo funciona por IPv6 y la EC2 no tiene IPv6.

**2. AWS EC2**
- Instancia Ubuntu con **IP elástica** (`13.185.122.84`).
- Grupo de seguridad, reglas de entrada: **22**, **80** y **443** abiertos a `0.0.0.0/0`.
- No hay que instalar nada: el primer despliegue instala Docker y crea 2 GB de swap.

**3. Cloudflare** — dos registros **A** en `jorgeup.fun`:

| Tipo | Nombre | Contenido |
|---|---|---|
| A | `aym-fe` | `13.185.122.84` |
| A | `aym-be` | `13.185.122.84` |

Funciona con el proxy encendido (nube naranja) o apagado (gris). Con proxy, `nslookup` muestra IPs de Cloudflare, y es
normal.

**4. Secrets de GitHub** — en el repositorio: *Settings → Secrets and variables → Actions → New repository secret*. Los
valores van sin comillas.

| Secret | Valor |
|---|---|
| `EC2_HOST` | `13.185.122.84` |
| `EC2_USER` | `ubuntu` |
| `EC2_SSH_KEY` | Contenido completo del `.pem` |
| `DATABASE_URL` | Cadena del Session pooler |
| `JWT_SECRET` | Texto aleatorio largo |
| `ADMIN_NUMERO` · `ADMIN_PASSWORD` | Administrador inicial |
| `LETSENCRYPT_EMAIL` | Tu correo |
| `GOOGLE_CLIENT_ID` | Opcional |

### Desplegar
```bash
git add .
git commit -m "Descripción del cambio"
git push origin master
```

En la pestaña **Actions** del repositorio corre **Desplegar en AWS EC2**:
1. **Construye las imágenes** del backend y del frontend en GitHub y las sube a `ghcr.io`. No se construyen en la EC2
   porque una t3.micro tiene 1 GB de RAM.
2. **Revisa los Secrets**; si falta alguno, se detiene y dice cuál.
3. **Genera `deploy/.env`** con los Secrets y copia `deploy/` a `~/bic/deploy` en la EC2.
4. **Ejecuta `remote-deploy.sh`**: Docker y swap (la primera vez) → `docker compose pull` → certificados de Let's Encrypt
   (la primera vez) → `docker compose up -d` → espera a que `/health` responda.
5. **Comprueba por HTTPS** el backend y el frontend.

El primer despliegue tarda unos 5–8 minutos; los siguientes, 2–3. Para volver a desplegar sin cambios:
*Actions → Desplegar en AWS EC2 → Run workflow*.

### Verificar
- https://aym-be.jorgeup.fun/health → `{"ok":true}`
- https://aym-fe.jorgeup.fun → pantalla de inicio de sesión

## 20. Operación y solución de problemas

### Comandos en la EC2
```bash
ssh -i tu-llave.pem ubuntu@13.185.122.84
cd ~/bic/deploy
docker compose ps                  # estado de los contenedores
docker compose logs -f backend     # logs del backend
docker compose logs -f nginx       # logs de Nginx
docker compose restart backend     # reiniciar un servicio
```

Los certificados se renuevan solos: Certbot revisa cada 12 h y Nginx se recarga cada 6 h.

### Problemas comunes

| Síntoma | Causa probable | Solución |
|---|---|---|
| «Faltan estos Secrets» en Actions | Falta algún Secret | Agrégalo en GitHub |
| `Permission denied (publickey)` | `EC2_USER` o `EC2_SSH_KEY` incorrectos | Revisa usuario (`ubuntu`) y el `.pem` completo |
| `Connection timed out` en SSH | Puerto 22 cerrado | Ábrelo en el grupo de seguridad |
| `password authentication failed` en el backend | Contraseña mal escrita en `DATABASE_URL` | Restablece la contraseña (solo letras y números) y actualiza el Secret |
| `ENETUNREACH` en el backend | Se usó la Direct connection (IPv6) | Usa la cadena del Session pooler |
| «Ejecuta primero db/schema.sql» | La base está vacía | Carga el esquema en Supabase |
| `503` o `521` de Cloudflare | El registro A apunta a otra IP, o Nginx no está corriendo | Compara `curl -I http://IP` con `curl -I http://dominio`; revisa los registros A y `docker compose ps` |
| Let's Encrypt falla | El dominio no llega a este servidor | El script lo comprueba antes; corrige el DNS y vuelve a desplegar (máx. 5 fallos por hora) |
| `***` en los logs de Actions | GitHub oculta cualquier texto igual a un Secret | Solo estético |
| No aparece el botón de Google | Falta `GOOGLE_CLIENT_ID` al compilar | Agrega el Secret y vuelve a desplegar |

Más detalle en `deploy/README.md`.

## 21. Notas de diseño

- **Turno:** se abre al iniciar sesión (tabla `sesion`) y su fecha de inicio viaja en el JWT. Al iniciar sesión otra vez,
  el sistema cierra el turno anterior y el token viejo deja de funcionar.
- **Cajas:** el servidor asigna la menor caja libre del pedido; 50 piezas por caja y la última lleva el sobrante
  (120 piezas → 50, 50, 20).
- **Etiqueta:** dice «LAPICERAS BIC». En la captura del prototipo aparece «BIG»; se usó BIC, como dice el documento de
  requerimientos.
- **Pedido eliminado:** solo si está «no iniciada» y su `id_pedido` nunca tuvo etiquetas. Una etiqueta movida a otro pedido
  con «editar» no deja rastro del pedido de origen (la bitácora no guarda el origen), así que ese pedido puede eliminarse.
- **Seguridad:** contraseñas con bcrypt, JWT de 8 h ligado al turno, roles revisados en cada ruta, CORS solo para
  `https://aym-fe.jorgeup.fun`, consultas parametrizadas, secretos solo en GitHub Secrets y solo Nginx publica puertos.

### Documentación relacionada
- `backend/README.md` — detalle del backend
- `frontend/README.md` — detalle del frontend
- `deploy/README.md` — despliegue paso a paso
- `TEMAS_DEFENSA.md` — los ocho temas del curso y dónde se ven en el proyecto
