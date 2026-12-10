// Keep registration rules aligned with the other application; this monorepo has no shared package.

export const ATTENTION_DURATIONS = [15, 20, 30, 45, 60] as const;

export interface WorkdayPlan {
  error: string | null;
  maxCapacity: number;
  unusedMinutes: number;
  slots: { startTime: string; endTime: string }[];
}

export function workdayPlan(
  startTime: string,
  endTime: string,
  durationMinutes: number,
  requestedPatients?: number,
): WorkdayPlan {
  const timeError = scheduleTimeError(startTime, endTime);
  if (timeError) return { error: timeError, maxCapacity: 0, unusedMinutes: 0, slots: [] };
  if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 180)
    return {
      error: 'Selecciona una duración entera entre 15 y 180 minutos.',
      maxCapacity: 0,
      unusedMinutes: 0,
      slots: [],
    };
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const format = (value: number) =>
    `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
  const availableMinutes = minutes(endTime) - minutes(startTime);
  const maxCapacity = Math.floor(availableMinutes / durationMinutes);
  const patients = requestedPatients === undefined ? maxCapacity : requestedPatients;
  if (!Number.isInteger(patients) || patients < 1 || patients > maxCapacity)
    return {
      error:
        maxCapacity === 0
          ? 'No cabe una atención completa en este horario.'
          : `Selecciona entre 1 y ${maxCapacity} pacientes.`,
      maxCapacity,
      unusedMinutes: availableMinutes,
      slots: [],
    };
  return {
    error: null,
    maxCapacity,
    unusedMinutes: availableMinutes - patients * durationMinutes,
    slots: Array.from({ length: patients }, (_, index) => ({
      startTime: format(minutes(startTime) + index * durationMinutes),
      endTime: format(minutes(startTime) + (index + 1) * durationMinutes),
    })),
  };
}

export const SCHEDULE_SHIFTS = [
  { name: 'Mañana', start: '08:00', end: '12:30' },
  { name: 'Tarde', start: '14:30', end: '19:30' },
] as const;

export const SCHEDULE_HOURS_HELP = `Horarios permitidos: ${SCHEDULE_SHIFTS.map(({ start, end }) => `${start}–${end}`).join(' y ')}.`;
export const PAST_SCHEDULE_DATE_ERROR = 'No se pueden registrar horarios en fechas pasadas.';

export function scheduleTimeError(start: string, end: string): string | null {
  const format = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!format.test(start) || !format.test(end)) return 'Selecciona horas válidas con formato HH:mm.';
  if (start >= end) return 'La hora de inicio debe ser anterior a la hora de fin';
  if (SCHEDULE_SHIFTS.some((shift) => start >= shift.start && end <= shift.end)) return null;
  if (start < SCHEDULE_SHIFTS[1].start && end > SCHEDULE_SHIFTS[0].end)
    return `El horario no puede abarcar el intervalo de descanso de ${SCHEDULE_SHIFTS[0].end} a ${SCHEDULE_SHIFTS[1].start}.`;
  return `El horario debe estar entre ${SCHEDULE_SHIFTS.map(({ start, end }) => `${start}–${end}`).join(' o ')}.`;
}

export function scheduleRegistrationError(date: string, start: string, end: string, today: string): string | null {
  if (date < today) return PAST_SCHEDULE_DATE_ERROR;
  return scheduleTimeError(start, end);
}

export const SCHEDULE_SELECTION_INTERVAL_MINUTES = 15;

export function scheduleTimeOptions(shiftName: string, start?: string): string[] {
  const shift = SCHEDULE_SHIFTS.find(({ name }) => name === shiftName);
  if (!shift || (start !== undefined && !scheduleTimeOptions(shiftName).includes(start))) return [];
  const times: string[] = [];
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  for (let minute = minutes(shift.start); minute <= minutes(shift.end); minute += SCHEDULE_SELECTION_INTERVAL_MINUTES) {
    const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    if (start === undefined ? time < shift.end : time > start) times.push(time);
  }
  return times;
}
