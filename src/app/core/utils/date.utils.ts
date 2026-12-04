/**
 * Utilitários de data sempre no fuso horário LOCAL.
 *
 * `new Date().toISOString()` converte para UTC: no Brasil (UTC-3), depois das 21h
 * isso já "pula" para o dia seguinte — e no último dia do mês, para o mês seguinte.
 */

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Data local no formato YYYY-MM-DD. */
export function toLocalIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Hoje (local) no formato YYYY-MM-DD. */
export function todayIso(): string {
  return toLocalIsoDate(new Date());
}

/** Mês atual (local) no formato YYYY-MM. */
export function currentMonthKey(): string {
  return todayIso().slice(0, 7);
}

/** Soma meses a um mês YYYY-MM e devolve YYYY-MM. */
export function addMonthsToKey(monthKey: string, months: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1 + months, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

/** Soma meses a uma data YYYY-MM-DD, limitando ao último dia do mês de destino. */
export function addMonthsToDate(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const lastDay = new Date(year, month - 1 + months + 1, 0).getDate();
  const date = new Date(year, month - 1 + months, Math.min(day, lastDay));
  return toLocalIsoDate(date);
}

/** Lista de meses YYYY-MM a partir do mês atual. */
export function upcomingMonthKeys(count: number): string[] {
  const start = currentMonthKey();
  return Array.from({ length: count }, (_, index) => addMonthsToKey(start, index));
}
