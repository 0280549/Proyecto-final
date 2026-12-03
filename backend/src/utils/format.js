const TZ = process.env.APP_TIMEZONE || 'America/Mexico_City';

const fmt = new Intl.DateTimeFormat('es-MX', {
  timeZone: TZ,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** dd/mm/aaaa hh:mm en la zona horaria de la planta (APP_TIMEZONE). */
export function fechaHora(value) {
  if (!value) return '';
  const parts = Object.fromEntries(fmt.formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export const ESTATUS_TEXTO = {
  no_iniciada: 'no iniciada',
  progreso: 'progreso',
  terminado: 'terminado',
};
