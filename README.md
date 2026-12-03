# Empresa BIC — control de etiquetas

Sistema web para generar, guardar e imprimir las etiquetas de producción por caja (operador) y para administrar
pedidos, empleados y el registro de etiquetas (administrador).

```
proyecto/
  backend/    API Express + PostgreSQL            → backend/README.md
  frontend/   React (Vite + Material UI)          → frontend/README.md
  deploy/     docker-compose, Nginx, Let's Encrypt → deploy/README.md
  db/         schema.sql (fuente de verdad) y migraciones
  TEMAS_DEFENSA.md   guía para explicar los temas del profesor
```

Todo vive en un solo repositorio (`0280549/Proyecto-final`). Cada `git push` a `master` despliega solo en la EC2
mediante `.github/workflows/deploy.yml` (ver `deploy/README.md`).

## Arranque rápido en local (Docker)

```bash
cd deploy
docker compose -f docker-compose.dev.yml up --build
```

Abre http://localhost:8080 e inicia sesión con el empleado `1` y la contraseña `admin123`
(administrador inicial). Desde **Pedidos** importa el CSV, crea un operador en **Empleados** y prueba el flujo.

## Base de datos

- `db/schema.sql` es la fuente de verdad y **no se modificó**.
- `db/migrations/001_etiquetas_eliminadas_no_cuentan.sql` es un parche aparte. El backend lo aplica solo al arrancar
  si todavía falta (copia en `backend/src/migrations/`); también se puede ejecutar a mano en Supabase.

**Por qué existe la migración.** En `schema.sql`, las funciones `recalcular_estatus()` y `validar_etiqueta()` y la vista
`pedido_avance` cuentan todas las etiquetas de un pedido, también las eliminadas lógicamente, y el trigger de estatus no se
dispara al marcar una etiqueta como eliminada. Los requerimientos piden que una etiqueta eliminada deje de contar para el
avance y libere su caja. Sin la migración, un pedido «terminado» no vuelve a «progreso» al eliminar una etiqueta y la caja
liberada no se puede volver a generar («Ya se generaron todas las etiquetas»).

## Notas de diseño

- **Turno**: se abre al iniciar sesión (tabla `sesion`) y su fecha de inicio viaja en el JWT. Al iniciar sesión otra vez,
  el sistema cierra el turno anterior y el token viejo deja de funcionar. La lista de Reimpresiones muestra solo las etiquetas
  del turno actual; el administrador ve todas.
- **Cajas**: el servidor asigna la menor caja libre del pedido; 50 piezas por caja y la última lleva el sobrante
  (120 piezas → 50, 50, 20).
- **Etiqueta**: «LAPICERAS BIC» (en la captura del prototipo aparece «BIG»; se usó BIC, como dice el documento).
- **Pedido eliminado**: solo si está «no iniciada» y su `id_pedido` nunca tuvo etiquetas. Una etiqueta que se movió
  a otro pedido con «editar» ya no deja rastro del pedido de origen en la BD (la bitácora no guarda el origen), por lo que ese
  pedido puede eliminarse.
