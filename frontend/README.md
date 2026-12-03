# Frontend — Empresa BIC control de etiquetas

Aplicación **React** (Vite + Material UI) en español, pensada para pantalla de escritorio.

## Pantallas

| Rol | Pantalla | Ruta |
|---|---|---|
| Ambos | Iniciar sesión (número de empleado y contraseña, o botón de Google) | `/login` |
| Operador | Generar etiqueta (vista previa en PDF + guardar e imprimir) | `/generar` |
| Operador | Reimpresiones (reimprimir, ver, editar, eliminar, reporte del turno) | `/reimpresiones` |
| Administrador | Pedidos (importar CSV, estatus y avance, eliminar no iniciados) | `/pedidos` |
| Administrador | Empleados (agregar, editar, desactivar) | `/empleados` |
| Administrador | Etiquetas (consultar, ver, imprimir, editar, Excel) | `/etiquetas` |

## Correr en local

```bash
cd frontend
cp .env.example .env     # VITE_API_URL=http://localhost:8001
npm install
npm run dev              # http://localhost:5173
```

Necesitas el backend corriendo y su `CORS_ORIGINS` debe incluir `http://localhost:5173`.

## Variables de entorno

Vite las lee **al compilar** (se incrustan en el JavaScript), por eso en Docker llegan como `ARG` de build.
Solo las que empiezan con `VITE_` llegan al navegador: **nunca pongas secretos aquí**.

| Variable | Para qué |
|---|---|
| `VITE_API_URL` | URL del backend, sin diagonal final (producción: `https://aym-be.jorgeup.fun`) |
| `VITE_GOOGLE_CLIENT_ID` | ID de cliente OAuth de Google; vacío = no se muestra el botón de Google |

## Sesión y token

- Al iniciar sesión el backend entrega un JWT de 8 h que se guarda en **`sessionStorage`**
  (se borra al cerrar la pestaña) y se envía en `Authorization: Bearer …` en cada petición (`src/api.js`).
- Si el servidor responde 401 (token vencido o turno cerrado al iniciar sesión en otro lugar), la app borra el
  token y regresa al login (`src/auth.jsx`).
- Cada rol solo ve sus módulos (`src/App.jsx`); el backend vuelve a validarlo en cada ruta.

## Google

En Google Cloud Console crea un *ID de cliente de OAuth* de tipo **Aplicación web** y agrega como
*Orígenes autorizados de JavaScript*: `http://localhost:5173`, `http://localhost:8080` y `https://aym-fe.jorgeup.fun`.
Solo entra quien tenga ese correo registrado como **correo de Google** de un empleado activo.

## Impresión

La etiqueta se genera como PDF en el backend. "Guardar e imprimir" y "Reimprimir" cargan ese PDF en un iframe fuera de
pantalla y llaman a `print()`; el navegador muestra el cuadro de impresión (en Chrome puedes elegir la impresora de
etiquetas y quitar márgenes). Si el navegador lo bloquea, abre el PDF en una pestaña nueva.

## Docker

```bash
docker build -t bic-frontend \
  --build-arg VITE_API_URL=http://localhost:8001 \
  --build-arg VITE_GOOGLE_CLIENT_ID= .
```

La imagen compila con Node y sirve los estáticos con Nginx (`nginx.conf` reenvía todas las rutas a `index.html`
para React Router).
