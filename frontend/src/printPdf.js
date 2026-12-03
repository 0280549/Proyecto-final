/**
 * Imprime un PDF (Blob) sin salir de la página: lo carga en un iframe oculto y llama a print().
 * Si el navegador no lo permite, lo abre en una pestaña nueva para imprimirlo desde ahí.
 */
export function printBlob(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    // fuera de pantalla pero con tamaño real: un iframe de 0×0 u oculto imprime en blanco en varios navegadores
    iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:430px;height:300px;border:0';
    iframe.src = url;

    const limpiar = () => {
      iframe.remove();
      URL.revokeObjectURL(url);
    };

    iframe.onload = () => {
      // el visor de PDF necesita un instante para pintar antes de imprimir
      setTimeout(() => {
        try {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
        } catch {
          window.open(url, '_blank');
        }
        setTimeout(limpiar, 60_000);
        resolve();
      }, 400);
    };
    document.body.appendChild(iframe);
  });
}
