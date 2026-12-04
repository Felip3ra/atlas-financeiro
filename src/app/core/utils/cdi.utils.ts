/**
 * Cálculos de rendimento atrelado ao CDI — mesma convenção do backend (Rust):
 * capitalização diária em dias úteis, base 252 dias/ano. Fins de semana e feriados
 * nacionais (calendário ANBIMA) não rendem. O valor é uma ESTIMATIVA bruta (antes de IR/IOF).
 */

const BUSINESS_DAYS_PER_YEAR = 252;
const AVERAGE_BUSINESS_DAYS_PER_MONTH = BUSINESS_DAYS_PER_YEAR / 12;

function parseIso(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

const FIXED_HOLIDAYS = new Set([
  '01-01', // Confraternização Universal
  '04-21', // Tiradentes
  '05-01', // Dia do Trabalho
  '09-07', // Independência
  '10-12', // Nossa Senhora Aparecida
  '11-02', // Finados
  '11-15', // Proclamação da República
  '12-25', // Natal
]);
const MOVABLE_OFFSETS = new Set([-48, -47, -2, 60]); // Carnaval (seg/ter), Sexta-feira Santa, Corpus Christi
const easterCache = new Map<number, number>();
const DAY_MS = 24 * 60 * 60 * 1000;

/** Feriado nacional do calendário usado pelo mercado (ANBIMA/B3) para o CDI. */
export function isNationalHoliday(date: Date): boolean {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const key = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (FIXED_HOLIDAYS.has(key)) {
    return true;
  }
  // Consciência Negra: feriado nacional a partir de 2024.
  if (key === '11-20' && date.getFullYear() >= 2024) {
    return true;
  }
  const year = date.getFullYear();
  if (!easterCache.has(year)) {
    easterCache.set(year, easterSunday(year).getTime());
  }
  const offset = Math.round((new Date(year, month - 1, day).getTime() - easterCache.get(year)!) / DAY_MS);
  return MOVABLE_OFFSETS.has(offset);
}

export function isBusinessDay(date: Date): boolean {
  const weekday = date.getDay();
  return weekday !== 0 && weekday !== 6 && !isNationalHoliday(date);
}

/** Dias úteis depois de `from` até `to`, inclusive (sem fins de semana nem feriados nacionais). */
export function businessDaysBetween(from: string, to: string): number {
  const start = parseIso(from);
  const end = parseIso(to);
  let count = 0;
  const cursor = new Date(start);
  cursor.setDate(cursor.getDate() + 1);
  while (cursor <= end) {
    if (isBusinessDay(cursor)) {
      count++;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/** Taxa diária efetiva para `percentage`% do CDI anual `cdiAnnualPercent`. */
export function dailyRate(cdiAnnualPercent: number, percentage: number): number {
  const dailyCdi = Math.pow(1 + cdiAnnualPercent / 100, 1 / BUSINESS_DAYS_PER_YEAR) - 1;
  return dailyCdi * (percentage / 100);
}

/** Taxa mensal efetiva média (≈21 dias úteis). */
export function monthlyRate(cdiAnnualPercent: number, percentage: number): number {
  return Math.pow(1 + dailyRate(cdiAnnualPercent, percentage), AVERAGE_BUSINESS_DAYS_PER_MONTH) - 1;
}

/** Valor estimado hoje partindo de `value` na data `from`. */
export function accrueCdi(
  value: number,
  cdiAnnualPercent: number,
  percentage: number,
  from: string,
  to: string
): number {
  const days = businessDaysBetween(from, to);
  if (value <= 0 || days <= 0 || percentage <= 0) {
    return value;
  }
  return value * Math.pow(1 + dailyRate(cdiAnnualPercent, percentage), days);
}

/** Meses até `target` só com o rendimento (sem novos depósitos). `null` se não alcança em 50 anos. */
export function monthsToReach(current: number, target: number, rateMonthly: number): number | null {
  if (current >= target) {
    return 0;
  }
  if (current <= 0 || rateMonthly <= 0) {
    return null;
  }
  const months = Math.ceil(Math.log(target / current) / Math.log(1 + rateMonthly));
  return months <= 600 ? months : null;
}
