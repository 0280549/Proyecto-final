// Pruebas de integración. Requieren un PostgreSQL con db/schema.sql y la migración 001 ya aplicados.
//   TEST_DATABASE_URL=postgresql://... npm test
// OJO: borran los datos de las tablas del sistema; usa una BD de pruebas, nunca la de producción.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  console.log('TEST_DATABASE_URL no definida: se omiten las pruebas de integración');
  process.exit(0);
}
process.env.DATABASE_URL = url;
process.env.DATABASE_SSL = 'false';
process.env.JWT_SECRET = 'prueba';
process.env.CORS_ORIGINS = 'https://aym-fe.jorgeup.fun';
process.env.ADMIN_NUMERO = '1';
process.env.ADMIN_PASSWORD = 'admin123';

const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/db.js');
const { seedAdmin } = await import('../src/seed.js');

let server;
let base;

const CSV = `id_pedido,id_cliente,cliente,producto,cantidad
1,1,Papelería El Lápiz,Azul,150
2,2,Oficinas Ramírez SA,Rojo,120
3,3,Colegio Monteverde,Negro,50
4,1,Papelería El Lápiz,azul ,100
2,2,Oficinas Ramírez SA,Rojo,999
5,4,Distribuidora Vega,Negro,abc
6,5,,Azul,10
7,5,Librería Herrera,Azul,0

`;

async function api(path, { method = 'GET', token, json, form, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  }
  if (form) body = form;
  const res = await fetch(base + path, { method, headers, body });
  if (raw) return res;
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

const login = (numero, password) => api('/api/auth/login', { method: 'POST', json: { numero_empleado: numero, password } });

before(async () => {
  await pool.query(
    'TRUNCATE bitacora_etiqueta, etiqueta, pedido, cliente, producto, sesion, empleado RESTART IDENTITY CASCADE'
  );
  await seedAdmin();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await pool.end();
});

const ctx = {};

test('login del administrador y empleados nuevos', async () => {
  const bad = await login(1, 'mal');
  assert.equal(bad.status, 401);
  const r = await login(1, 'admin123');
  assert.equal(r.status, 200);
  assert.equal(r.data.usuario.rol, 'administrador');
  ctx.admin = r.data.token;

  const nuevo = await api('/api/empleados', {
    method: 'POST',
    token: ctx.admin,
    json: { numero_empleado: 10, nombre: 'Ana', apellido: 'López', turno: 'Matutino', rol: 'operador', password: 'secreto1' },
  });
  assert.equal(nuevo.status, 201);
  assert.equal(nuevo.data.password_hash, undefined);
  const dup = await api('/api/empleados', {
    method: 'POST',
    token: ctx.admin,
    json: { numero_empleado: 10, nombre: 'X', apellido: 'Y', turno: 'Matutino', rol: 'operador', password: 'secreto1' },
  });
  assert.equal(dup.status, 409);
  await api('/api/empleados', {
    method: 'POST',
    token: ctx.admin,
    json: { numero_empleado: 11, nombre: 'Beto', apellido: 'Ruiz', turno: 'Vespertino', rol: 'operador', password: 'secreto2' },
  });
});

test('importar CSV: validaciones, duplicados y resumen', async () => {
  const fd = new FormData();
  fd.append('archivo', new Blob([CSV], { type: 'text/csv' }), 'pedidos.csv');
  const r = await api('/api/pedidos/importar', { method: 'POST', token: ctx.admin, form: fd });
  assert.equal(r.status, 200);
  assert.equal(r.data.importados, 4); // 1,2,3,4
  assert.equal(r.data.omitidos.length, 1);
  assert.equal(r.data.omitidos[0].fila, 6);
  assert.equal(r.data.errores.length, 3); // abc, cliente vacío, cantidad 0
  assert.deepEqual(r.data.errores.map((e) => e.fila), [7, 8, 9]);

  // "Azul" y "azul " son el mismo producto
  const prods = await pool.query('SELECT nombre FROM producto ORDER BY nombre');
  assert.deepEqual(prods.rows.map((p) => p.nombre), ['Azul', 'Negro', 'Rojo']);

  // Reimportar: todo se omite sin duplicar
  const fd2 = new FormData();
  fd2.append('archivo', new Blob([CSV]), 'pedidos.csv');
  const r2 = await api('/api/pedidos/importar', { method: 'POST', token: ctx.admin, form: fd2 });
  assert.equal(r2.data.importados, 0);
  assert.equal(r2.data.omitidos.length, 5);

  const lista = await api('/api/pedidos?pageSize=50', { token: ctx.admin });
  assert.equal(lista.data.total, 4);
  assert.ok(lista.data.rows.every((p) => p.estatus === 'no_iniciada'));
});

test('CSV sin columnas requeridas se rechaza', async () => {
  const fd = new FormData();
  fd.append('archivo', new Blob(['a,b\n1,2\n']), 'x.csv');
  const r = await api('/api/pedidos/importar', { method: 'POST', token: ctx.admin, form: fd });
  assert.equal(r.status, 400);
});

test('operador: 120 piezas dan 3 cajas (50, 50, 20); estatus progreso → terminado', async () => {
  const a = await login(10, 'secreto1');
  ctx.ana = a.data.token;

  const prev = await api('/api/etiquetas/preview?pedido=2', { token: ctx.ana, raw: true });
  assert.equal(prev.status, 200);
  assert.equal(prev.headers.get('content-type'), 'application/pdf');
  const buf = Buffer.from(await prev.arrayBuffer());
  assert.equal(buf.subarray(0, 4).toString(), '%PDF');
  assert.equal(prev.headers.get('x-caja'), '1');

  const piezas = [];
  for (let i = 0; i < 3; i++) {
    const r = await api('/api/etiquetas', { method: 'POST', token: ctx.ana, json: { pedido_numero: 2 } });
    assert.equal(r.status, 201);
    assert.equal(r.data.caja, i + 1);
    piezas.push(r.data.piezas);
    if (i === 0) {
      const p = await pool.query('SELECT estatus FROM pedido WHERE numero = 2');
      assert.equal(p.rows[0].estatus, 'progreso');
    }
  }
  assert.deepEqual(piezas, [50, 50, 20]);
  assert.equal((await pool.query('SELECT estatus FROM pedido WHERE numero = 2')).rows[0].estatus, 'terminado');

  const extra = await api('/api/etiquetas', { method: 'POST', token: ctx.ana, json: { pedido_numero: 2 } });
  assert.equal(extra.status, 409);
});

test('concurrencia: dos operadores en el mismo pedido no repiten caja ni exceden el total', async () => {
  const b = await login(11, 'secreto2');
  ctx.beto = b.data.token;
  // pedido 1 = 150 piezas = 3 cajas; lanzamos 8 peticiones a la vez
  const reqs = [];
  for (let i = 0; i < 8; i++) {
    reqs.push(api('/api/etiquetas', { method: 'POST', token: i % 2 ? ctx.ana : ctx.beto, json: { pedido_numero: 1 } }));
  }
  const res = await Promise.all(reqs);
  assert.equal(res.filter((r) => r.status === 201).length, 3);
  assert.equal(res.filter((r) => r.status === 409).length, 5);
  const cajas = res.filter((r) => r.status === 201).map((r) => r.data.caja).sort();
  assert.deepEqual(cajas, [1, 2, 3]);
});

test('el operador solo ve y toca lo suyo; el admin no elimina', async () => {
  const mias = await api('/api/etiquetas?pageSize=50', { token: ctx.ana });
  const deBeto = await api('/api/etiquetas?pageSize=50', { token: ctx.beto });
  const todas = await api('/api/etiquetas?pageSize=50', { token: ctx.admin });
  assert.equal(todas.data.total, 6);
  assert.equal(mias.data.total + deBeto.data.total - 3, 3); // ana: 3 de ped.2 + parte de ped.1
  const ajena = deBeto.data.rows.find((e) => !mias.data.rows.some((m) => m.id === e.id));
  if (ajena) {
    assert.equal((await api(`/api/etiquetas/${ajena.id}`, { token: ctx.ana })).status, 404);
    assert.equal((await api(`/api/etiquetas/${ajena.id}`, { method: 'DELETE', token: ctx.ana })).status, 404);
  }
  const unaMia = mias.data.rows[0];
  assert.equal((await api(`/api/etiquetas/${unaMia.id}`, { method: 'DELETE', token: ctx.admin })).status, 403);
  assert.equal((await api('/api/pedidos', { token: ctx.ana })).status, 403);
  assert.equal((await api('/api/empleados', { token: ctx.ana })).status, 403);
});

test('eliminar: caja libre, pedido terminado vuelve a progreso y la siguiente etiqueta la reutiliza', async () => {
  const mias = (await api('/api/etiquetas?pageSize=50&column=pedido&operator=equals&value=2', { token: ctx.ana })).data.rows;
  const caja2 = mias.find((e) => e.caja === 2);
  const del = await api(`/api/etiquetas/${caja2.id}`, { method: 'DELETE', token: ctx.ana });
  assert.equal(del.status, 200);

  assert.equal((await pool.query('SELECT estatus FROM pedido WHERE numero = 2')).rows[0].estatus, 'progreso');
  const av = await pool.query('SELECT * FROM pedido_avance WHERE pedido_numero = 2');
  assert.equal(Number(av.rows[0].porcentaje_avance), 66.67);
  // la fila se conserva (borrado lógico) y la bitácora también
  assert.equal((await pool.query('SELECT eliminada FROM etiqueta WHERE id = $1', [caja2.id])).rows[0].eliminada, true);
  assert.equal((await pool.query(`SELECT count(*)::int n FROM bitacora_etiqueta WHERE accion = 'eliminar'`)).rows[0].n, 1);
  // ya no aparece en la lista
  const lista = await api('/api/etiquetas?pageSize=50&column=pedido&operator=equals&value=2', { token: ctx.ana });
  assert.equal(lista.data.total, 2);

  const nueva = await api('/api/etiquetas', { method: 'POST', token: ctx.ana, json: { pedido_numero: 2 } });
  assert.equal(nueva.status, 201);
  assert.equal(nueva.data.caja, 2);
  assert.equal(nueva.data.piezas, 50);
  assert.equal((await pool.query('SELECT estatus FROM pedido WHERE numero = 2')).rows[0].estatus, 'terminado');
});

test('editar: cambia de pedido, recalcula caja y piezas, y rechaza si el destino está completo', async () => {
  // Pedido 3 (50 piezas = 1 caja) y pedido 4 (100 piezas = 2 cajas)
  const e3 = await api('/api/etiquetas', { method: 'POST', token: ctx.beto, json: { pedido_numero: 3 } });
  assert.equal(e3.data.piezas, 50);
  assert.equal((await pool.query('SELECT estatus FROM pedido WHERE numero = 3')).rows[0].estatus, 'terminado');

  // destino completo (pedido 2) → rechazado
  const rechazo = await api(`/api/etiquetas/${e3.data.id}`, { method: 'PATCH', token: ctx.beto, json: { pedido_numero: 2 } });
  assert.equal(rechazo.status, 409);

  // mover a pedido 4: toma la caja 1 con 50 piezas; el pedido 3 vuelve a 'no_iniciada'
  const ok = await api(`/api/etiquetas/${e3.data.id}`, { method: 'PATCH', token: ctx.beto, json: { pedido_numero: 4 } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.pedido_numero, 4);
  assert.equal(ok.data.caja, 1);
  assert.equal(ok.data.cliente, 'Papelería El Lápiz');
  assert.equal((await pool.query('SELECT estatus FROM pedido WHERE numero = 3')).rows[0].estatus, 'no_iniciada');
  assert.equal((await pool.query('SELECT estatus FROM pedido WHERE numero = 4')).rows[0].estatus, 'progreso');

  // Un pedido "no iniciada" cuya única etiqueta se eliminó lógicamente conserva la fila: no se puede borrar.
  const fd = new FormData();
  fd.append(
    'archivo',
    new Blob(['id_pedido,id_cliente,cliente,producto,cantidad\n8,8,Cliente Ocho,Verde,30\n9,9,Cliente Nuevo,Verde,30\n']),
    'n.csv'
  );
  await api('/api/pedidos/importar', { method: 'POST', token: ctx.admin, form: fd });
  const e8 = await api('/api/etiquetas', { method: 'POST', token: ctx.beto, json: { pedido_numero: 8 } });
  assert.equal(e8.data.piezas, 30);
  assert.equal((await api(`/api/etiquetas/${e8.data.id}`, { method: 'DELETE', token: ctx.beto })).status, 200);
  assert.equal((await pool.query('SELECT estatus FROM pedido WHERE numero = 8')).rows[0].estatus, 'no_iniciada');
  assert.equal((await api('/api/pedidos/8', { method: 'DELETE', token: ctx.admin })).status, 409);
  // uno que nunca tuvo etiquetas sí se elimina; uno en progreso no
  assert.equal((await api('/api/pedidos/9', { method: 'DELETE', token: ctx.admin })).status, 200);
  assert.equal((await api('/api/pedidos/4', { method: 'DELETE', token: ctx.admin })).status, 409);
});

test('reimprimir queda en la bitácora; PDF de la etiqueta', async () => {
  const lista = (await api('/api/etiquetas?pageSize=5', { token: ctx.admin })).data.rows;
  const id = lista[0].id;
  assert.equal((await api(`/api/etiquetas/${id}/reimprimir`, { method: 'POST', token: ctx.admin })).status, 200);
  assert.equal((await pool.query(`SELECT count(*)::int n FROM bitacora_etiqueta WHERE accion='reimprimir'`)).rows[0].n, 1);
  const pdf = await api(`/api/etiquetas/${id}/pdf`, { token: ctx.admin, raw: true });
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
});

test('filtros, orden y paginación; operadores no válidos se rechazan', async () => {
  const r = await api('/api/etiquetas?column=cliente&operator=contains&value=lápiz&sort=caja&order=desc&page=0&pageSize=2', { token: ctx.admin });
  assert.equal(r.status, 200);
  assert.ok(r.data.rows.length <= 2);
  assert.ok(r.data.rows.every((e) => /lápiz/i.test(e.cliente)));
  assert.equal((await api('/api/etiquetas?column=password&value=x', { token: ctx.admin })).status, 400);
  assert.equal((await api('/api/etiquetas?column=cliente&operator=drop&value=x', { token: ctx.admin })).status, 400);
  // inyección: se trata como texto
  const inj = await api(`/api/etiquetas?column=cliente&operator=contains&value=${encodeURIComponent("'; DROP TABLE etiqueta;--")}`, { token: ctx.admin });
  assert.equal(inj.status, 200);
  assert.equal(inj.data.total, 0);
});

test('exportaciones a Excel', async () => {
  const lista = await api('/api/etiquetas/export', { token: ctx.admin, raw: true });
  assert.equal(lista.status, 200);
  assert.match(lista.headers.get('content-type'), /spreadsheetml/);
  const buf = Buffer.from(await lista.arrayBuffer());
  assert.equal(buf.subarray(0, 2).toString(), 'PK');

  const rep = await api('/api/reportes/turno', { token: ctx.ana, raw: true });
  assert.equal(rep.status, 200);
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(await rep.arrayBuffer()));
  assert.equal(wb.getWorksheet('Etiquetas del turno').getRow(2).getCell(2).value >= 1, true);
  const avance = wb.getWorksheet('Avance de pedidos');
  assert.ok(avance.rowCount >= 2);
  assert.equal((await api('/api/reportes/turno', { token: ctx.admin })).status, 403);
});

test('turno: al volver a iniciar sesión se cierra la anterior y el token viejo deja de servir', async () => {
  const viejo = ctx.ana;
  const nuevo = (await login(10, 'secreto1')).data;
  assert.equal((await api('/api/auth/me', { token: viejo })).status, 401);
  // el turno nuevo no ve las etiquetas del anterior…
  const lista = await api('/api/etiquetas?pageSize=50', { token: nuevo.token });
  assert.equal(lista.data.total, 0);
  // …pero el administrador sí las ve
  const adm = await api('/api/etiquetas?pageSize=50&column=empleado&value=Ana', { token: ctx.admin });
  assert.ok(adm.data.total > 0);
  const abiertas = await pool.query('SELECT count(*)::int n FROM sesion WHERE empleado_id = 2 AND fin IS NULL');
  assert.equal(abiertas.rows[0].n, 1);

  // logout cierra el turno
  assert.equal((await api('/api/auth/logout', { method: 'POST', token: nuevo.token })).status, 200);
  assert.equal((await api('/api/auth/me', { token: nuevo.token })).status, 401);
});

test('empleado desactivado no entra y pierde su sesión; no se puede dejar sin administradores', async () => {
  const lista = (await api('/api/empleados?pageSize=50', { token: ctx.admin })).data.rows;
  const beto = lista.find((e) => e.numero_empleado === 11);
  const adm = lista.find((e) => e.numero_empleado === 1);
  const r = await api(`/api/empleados/${beto.id}`, { method: 'PATCH', token: ctx.admin, json: { activo: false } });
  assert.equal(r.data.activo, false);
  assert.equal((await login(11, 'secreto2')).status, 403);
  assert.equal((await api('/api/auth/me', { token: ctx.beto })).status, 401);
  const yo = await api(`/api/empleados/${adm.id}`, { method: 'PATCH', token: ctx.admin, json: { activo: false } });
  assert.equal(yo.status, 409);
  // sus etiquetas se conservan
  const n = await pool.query('SELECT count(*)::int n FROM etiqueta WHERE empleado_id = $1', [beto.id]);
  assert.ok(n.rows[0].n > 0);
});

test('CORS: solo el origen del frontend', async () => {
  const ok = await fetch(base + '/api/auth/login', {
    method: 'OPTIONS',
    headers: { Origin: 'https://aym-fe.jorgeup.fun', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' },
  });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://aym-fe.jorgeup.fun');
  const mal = await fetch(base + '/api/auth/login', {
    method: 'OPTIONS',
    headers: { Origin: 'https://malo.example', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(mal.headers.get('access-control-allow-origin'), null);
});
