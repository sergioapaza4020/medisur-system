export type RecurrenceType = 'ONCE' | 'WEEKLY';
export interface RecurrencePeriod {
  date: string;
  endDate?: string | null;
  daysOfWeek?: number[];
  recurrenceType?: RecurrenceType;
}
export const WEEK_DAYS = [
  { value: 1, short: 'L', name: 'Lunes' },
  { value: 2, short: 'M', name: 'Martes' },
  { value: 3, short: 'X', name: 'Miércoles' },
  { value: 4, short: 'J', name: 'Jueves' },
  { value: 5, short: 'V', name: 'Viernes' },
  { value: 6, short: 'S', name: 'Sábado' },
  { value: 0, short: 'D', name: 'Domingo' },
];
export function calendarDay(date: string) {
  return new Date(date + 'T12:00:00Z').getUTCDay();
}
export function addCalendarDays(date: string, amount: number) {
  const value = new Date(date + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + amount);
  if (value.getUTCFullYear() > 9999) return '9999-12-31';
  return (
    String(value.getUTCFullYear()).padStart(4, '0') +
    '-' +
    String(value.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(value.getUTCDate()).padStart(2, '0')
  );
}
export function recurrenceError(period: RecurrencePeriod): string | null {
  const valid = (date: string) =>
    /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date) && addCalendarDays(date, 0) === date;
  if (!valid(period.date) || (period.endDate != null && !valid(period.endDate)))
    return 'Selecciona fechas válidas para la repetición.';
  if (period.recurrenceType !== undefined && !['ONCE', 'WEEKLY'].includes(period.recurrenceType))
    return 'Selecciona una repetición válida.';
  if (period.recurrenceType !== 'WEEKLY')
    return period.endDate || period.daysOfWeek?.length
      ? 'Una jornada única no admite días ni fecha final de repetición.'
      : null;
  if (
    !period.daysOfWeek?.length ||
    period.daysOfWeek.length > 7 ||
    new Set(period.daysOfWeek).size !== period.daysOfWeek.length ||
    period.daysOfWeek.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
  )
    return 'Selecciona al menos un día de repetición válido.';
  if (period.endDate && period.endDate < period.date)
    return 'La fecha final debe ser igual o posterior a la fecha inicial.';
  if (!occurrenceDates(period, period.date, period.endDate || '9999-12-31', 1).length)
    return 'No hay ocurrencias para los días y fechas seleccionados.';
  return null;
}
export function occurrenceDates(
  period: RecurrencePeriod,
  from = period.date,
  to = period.endDate || '9999-12-31',
  limit = 8,
): string[] {
  const start = from > period.date ? from : period.date;
  const end = period.endDate && period.endDate < to ? period.endDate : to;
  if (period.recurrenceType !== 'WEEKLY')
    return period.date >= from && period.date <= to ? [period.date] : [];
  const result: string[] = [];
  // Every valid weekly pattern has an occurrence within seven days. Preview never scans years.
  for (
    let date = start, inspected = 0;
    date <= end && result.length < limit && inspected < limit * 7 + 7;
    inspected++
  ) {
    if (period.daysOfWeek?.includes(calendarDay(date))) result.push(date);
    const next = addCalendarDays(date, 1);
    if (next === date) break;
    date = next;
  }
  return result;
}
export function periodsOverlap(a: RecurrencePeriod, b: RecurrencePeriod): boolean {
  const from = a.date > b.date ? a.date : b.date;
  const aEnd = a.recurrenceType === 'WEEKLY' ? a.endDate || '9999-12-31' : a.date;
  const bEnd = b.recurrenceType === 'WEEKLY' ? b.endDate || '9999-12-31' : b.date;
  const to = aEnd < bEnd ? aEnd : bEnd;
  if (from > to) return false;
  const aDays = a.recurrenceType === 'WEEKLY' ? a.daysOfWeek || [] : [calendarDay(a.date)];
  const bDays = b.recurrenceType === 'WEEKLY' ? b.daysOfWeek || [] : [calendarDay(b.date)];
  return (
    occurrenceDates(
      {
        date: from,
        endDate: to,
        recurrenceType: 'WEEKLY',
        daysOfWeek: aDays.filter((day) => bDays.includes(day)),
      },
      from,
      to,
      1,
    ).length > 0
  );
}
