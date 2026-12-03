const fmt = new Intl.DateTimeFormat('es-MX', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** 12/05/2025 12:00 */
export function fechaHora(value) {
  if (!value) return '';
  const p = Object.fromEntries(fmt.formatToParts(new Date(value)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

export const ESTATUS = {
  no_iniciada: 'no iniciada',
  progreso: 'progreso',
  terminado: 'terminado',
};
