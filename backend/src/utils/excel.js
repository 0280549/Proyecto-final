import ExcelJS from 'exceljs';

/** Hoja con encabezado en negritas, filtro y anchos razonables. */
export function agregarHoja(workbook, nombre, columnas, filas) {
  const ws = workbook.addWorksheet(nombre);
  ws.columns = columnas.map((c) => ({ header: c.header, key: c.key, width: c.width || 18 }));
  ws.addRows(filas);
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1976D2' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  if (filas.length) ws.autoFilter = { from: 'A1', to: { row: 1, column: columnas.length } };
  return ws;
}

export const nuevoLibro = () => {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Empresa BIC control de etiquetas';
  wb.created = new Date();
  return wb;
};

export async function enviarLibro(res, workbook, nombreArchivo) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);
  await workbook.xlsx.write(res);
  res.end();
}
