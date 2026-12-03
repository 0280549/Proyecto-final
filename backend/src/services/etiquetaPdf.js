import PDFDocument from 'pdfkit';

// RNF-03: 430 px de ancho por 300 px de alto, diseño "Etiqueta de producción – Lapiceras BIC".
// 1 px = 1 pt en el PDF, así que la página mide exactamente 430 × 300.
const W = 430;
const H = 300;
const AZUL = '#0A62D6';
const AZUL_OSCURO = '#0B3A8F';
const TEXTO = '#0F1B3D';
const GRIS = '#4A5878';
const LINEA = '#D3DAE8';

function bolígrafo(doc, x, y, ang) {
  doc.save();
  doc.translate(x, y).rotate(ang);
  // cuerpo transparente
  doc.roundedRect(0, -4, 78, 8, 3).fillAndStroke('#DCE8FB', '#8FB0E8');
  // tapón y punta azules
  doc.roundedRect(54, -4.5, 24, 9, 3).fill(AZUL);
  doc.polygon([0, -4], [-14, 0], [0, 4]).fill(AZUL);
  doc.circle(-15, 0, 1.4).fill(AZUL_OSCURO);
  // clip
  doc.rect(60, 4, 16, 2).fill(AZUL_OSCURO);
  doc.restore();
}

/**
 * Genera el PDF de una etiqueta. Devuelve un Buffer.
 * datos: { caja, piezas, producto, cliente, pedido }
 */
export function generarEtiquetaPdf({ caja, piezas, producto, cliente, pedido }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: [W, H],
      margin: 0,
      info: { Title: `Etiqueta pedido ${pedido} caja ${caja}`, Author: 'Empresa BIC' },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, W, H).fill('#FFFFFF');
    doc.roundedRect(8, 8, W - 16, H - 16, 10).lineWidth(2).stroke(AZUL);

    // Encabezado
    doc.fillColor(TEXTO).font('Helvetica-Bold').fontSize(23).text('Etiqueta de producción', 26, 22, { lineBreak: false });
    doc.fillColor(GRIS).font('Helvetica-Bold').fontSize(11.5).text('LAPICERAS BIC', 26, 52, { characterSpacing: 1.8, lineBreak: false });
    doc.rect(26, 72, 38, 3).fill(AZUL);

    // Bolígrafos y garabato, arriba a la derecha
    bolígrafo(doc, 318, 62, -28);
    bolígrafo(doc, 340, 66, -28);
    doc
      .moveTo(338, 76)
      .bezierCurveTo(350, 66, 356, 80, 366, 70)
      .bezierCurveTo(374, 62, 378, 74, 392, 68)
      .lineWidth(2)
      .stroke(AZUL);

    // Filas
    const filas = [
      ['Caja:', String(caja)],
      ['Piezas:', String(piezas)],
      ['Producto:', String(producto)],
      ['Cliente:', String(cliente)],
      ['Pedido:', String(pedido)],
    ];
    const x0 = 26;
    const xVal = 130;
    const alto = 38;
    let y = 90;
    for (const [etq, val] of filas) {
      doc.fillColor(GRIS).font('Helvetica-Bold').fontSize(13).text(etq, x0, y + 11, { lineBreak: false });
      doc
        .fillColor(TEXTO)
        .font('Helvetica-Bold')
        .fontSize(13)
        .text(val, xVal, y + 11, { width: W - xVal - 26, height: 16, ellipsis: true, lineBreak: false });
      doc.moveTo(x0, y + alto - 4).lineTo(W - 26, y + alto - 4).lineWidth(1).stroke(LINEA);
      y += alto;
    }

    doc.end();
  });
}
