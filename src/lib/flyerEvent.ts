import type { Flyer } from '../types';

/**
 * Horários do evento do flyer e expiração do pin temporário.
 * O pin temporário (flyer com endereço fora do mapa) fica visível até o
 * horário final do evento; depois some sozinho, mas o flyer continua.
 */

export interface EventWindow {
  startsAt: Date;
  endsAt: Date;
}

/** "22:00" -> "22h"; "22:30" -> "22h30". */
export function formatClock(date: Date): string {
  const h = date.getHours();
  const m = date.getMinutes();
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

function parseLocal(dateValue: string, timeValue: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeValue);
  if (!dateMatch || !timeMatch) return null;
  const [, y, mo, d] = dateMatch;
  const [, h, mi] = timeMatch;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Monta início/fim a partir da data e dos horários do formulário.
 * Horário final menor (ou igual) ao inicial = madrugada do dia seguinte
 * (ex.: começa 22h e termina 04h).
 */
export function eventWindow(
  dateValue: string,
  startTime: string,
  endTime: string,
): EventWindow | null {
  const startsAt = parseLocal(dateValue, startTime);
  const endsAt = parseLocal(dateValue, endTime);
  if (!startsAt || !endsAt) return null;
  if (endsAt.getTime() <= startsAt.getTime()) {
    endsAt.setDate(endsAt.getDate() + 1);
  }
  return { startsAt, endsAt };
}

/** "Sábado • 03/01" a partir do início do evento. */
export function eventDateLabel(startsAt: Date): string {
  const weekday = startsAt.toLocaleDateString('pt-BR', { weekday: 'long' });
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const day = String(startsAt.getDate()).padStart(2, '0');
  const month = String(startsAt.getMonth() + 1).padStart(2, '0');
  return `${capitalized} • ${day}/${month}`;
}

/** "22h–04h" a partir da janela do evento. */
export function eventTimeLabel(window: EventWindow): string {
  return `${formatClock(window.startsAt)}–${formatClock(window.endsAt)}`;
}

/** Flyer com endereço próprio (fora do mapa) = pin temporário. */
export function hasTemporaryPin(flyer: Flyer): boolean {
  return (
    !flyer.venueId &&
    typeof flyer.lat === 'number' &&
    typeof flyer.lng === 'number' &&
    Boolean(flyer.endsAt)
  );
}

/** O pin temporário ainda está no mapa neste instante? */
export function isTemporaryPinActive(flyer: Flyer, now: Date = new Date()): boolean {
  if (!hasTemporaryPin(flyer) || !flyer.endsAt) return false;
  const endsAt = new Date(flyer.endsAt).getTime();
  return !Number.isNaN(endsAt) && now.getTime() < endsAt;
}

/** O evento de pin temporário já acabou (pin expirado)? */
export function isTemporaryPinExpired(flyer: Flyer, now: Date = new Date()): boolean {
  return hasTemporaryPin(flyer) && !isTemporaryPinActive(flyer, now);
}
