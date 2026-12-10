import type { ComponentProps } from 'react';
import type * as ReactModule from 'react';

import { renderToStaticMarkup } from 'react-dom/server';
import type * as MuiModule from '@mui/material';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ScheduleRegistration from './ScheduleRegistration';
import type ScheduleDateField from './ScheduleDateField';

const mocks = vi.hoisted(() => ({
  index: 0,
  states: [] as unknown[],
  authorized: true,
  submit: null as null | (() => Promise<void>),
  create: vi.fn(),
  update: vi.fn(),
  fields: new Map<string, ComponentProps<typeof MuiModule.TextField>>(),
  shiftChange: null as ComponentProps<typeof MuiModule.ToggleButtonGroup>['onChange'] | null,
  durationChange: null as ComponentProps<typeof MuiModule.ToggleButtonGroup>['onChange'] | null,
  dayChange: null as ComponentProps<typeof MuiModule.ToggleButtonGroup>['onChange'] | null,
  durationValue: null as unknown,
  snackbar: null as ComponentProps<typeof MuiModule.Snackbar> | null,
  buttons: new Map<string, ComponentProps<typeof MuiModule.Button>>(),
  icons: new Map<string, ComponentProps<typeof MuiModule.IconButton>>(),
}));
vi.mock('react', async (original) => {
  const actual = await original<typeof ReactModule>();
  return {
    ...actual,
    useEffect: vi.fn(),
    useState: (initial: unknown) => {
      const index = mocks.index++;
      if (index >= 21) return [initial, vi.fn()];
      if (!(index in mocks.states)) mocks.states[index] = initial;
      return [
        mocks.states[index],
        (value: unknown) => {
          mocks.states[index] = value;
        },
      ];
    },
  };
});
vi.mock('@mui/material', async (original) => {
  const actual = await original<typeof MuiModule>();
  return {
    ...actual,
    Snackbar: (props: ComponentProps<typeof actual.Snackbar>) => {
      mocks.snackbar = props;
      return props.open ? <div>{props.children}</div> : null;
    },
    ToggleButtonGroup: (props: ComponentProps<typeof actual.ToggleButtonGroup>) => {
      if (props['aria-labelledby'] === 'schedule-shift-label') mocks.shiftChange = props.onChange;
      else if (props['aria-labelledby'] === 'workday-duration-label') {
        mocks.durationChange = props.onChange;
        mocks.durationValue = props.value;
      } else if (props['aria-labelledby'] === 'recurrence-days-label') mocks.dayChange = props.onChange;
      return <actual.ToggleButtonGroup {...props} />;
    },
    Button: (props: ComponentProps<typeof actual.Button>) => {
      mocks.buttons.set(String(props.children), props);
      return <actual.Button {...props} />;
    },
    IconButton: (props: ComponentProps<typeof actual.IconButton>) => {
      mocks.icons.set(String(props['aria-label']), props);
      return <actual.IconButton {...props} />;
    },
    TextField: (props: ComponentProps<typeof actual.TextField>) => {
      mocks.fields.set(String(props.label), props);
      return <actual.TextField {...props} />;
    },
    Box: (props: ComponentProps<typeof actual.Box> & { component?: string }) => {
      if (props.component === 'form')
        mocks.submit = () => (props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault: vi.fn() });
      return <actual.Box {...props} />;
    },
  };
});
vi.mock('@/components/auth/AuthGuard', () => ({ useAuth: () => ({ hasPermission: () => mocks.authorized }) }));
vi.mock('@/services/schedules/schedulesService', () => ({
  schedulesService: { createWorkday: mocks.create, update: mocks.update },
}));
vi.mock('./ScheduleDateField', async () => {
  const { TextField } = await import('@mui/material');
  return {
    default: (props: ComponentProps<typeof ScheduleDateField>) => (
      <TextField
        label={props.label ?? 'Fecha inicial'}
        value={props.value}
        disabled={props.disabled}
        type='date'
        error={Boolean(props.value && props.value < (props.minDate ?? props.today))}
        helperText={
          props.value && props.value < (props.minDate ?? props.today)
            ? 'No se pueden registrar horarios en fechas pasadas.'
            : undefined
        }
        slotProps={{ htmlInput: { min: props.minDate ?? props.today } }}
        onChange={(event) => props.onChange(event.target.value)}
      />
    ),
  };
});
const specialties = {
  data: [{ idSpecialty: 2, name: 'Cardiología' }],
  meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
};
function render(schedule?: ComponentProps<typeof ScheduleRegistration>['schedule']) {
  mocks.states[6] = { query: mocks.states[0], refresh: 0 };
  mocks.index = 0;
  return renderToStaticMarkup(<ScheduleRegistration schedule={schedule} />);
}
function options(label: string) {
  const html = renderToStaticMarkup(<>{mocks.fields.get(label)?.children}</>);
  return [...html.matchAll(/value="([^"]+)"/g)].map((match) => match[1]);
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-02T22:00:00Z'));
  vi.clearAllMocks();
  mocks.authorized = true;
  mocks.submit = null;
  mocks.fields.clear();
  mocks.buttons.clear();
  mocks.icons.clear();
  mocks.states = [{ page: 1, limit: 10 }, specialties, '2', '2026-11-02', '09:00', '10:00', false, false, '', '', 0];
  mocks.states[12] = 'Mañana';
  mocks.states[13] = 30;
  mocks.states[14] = null;
  mocks.states[15] = '';
  mocks.states[16] = 'ONCE';
  mocks.states[17] = [];
  mocks.states[18] = 'UNTIL';
  mocks.states[19] = '';
  mocks.states[20] = false;
});
afterEach(() => vi.useRealTimers());
describe('Schedule registration form', () => {
  it('keeps custom duration as an alternative and returns to a quick button with one active value', () => {
    mocks.states[4] = '08:00';
    mocks.states[5] = '12:30';
    render();
    mocks.fields.get('Otra duración')?.onChange?.({ target: { value: '25' } } as never);
    expect(mocks.states[13]).toBe(25);
    expect(mocks.states[20]).toBe(true);
    expect(render()).toContain('hasta 10 pacientes');
    expect(mocks.durationValue).toBeNull();
    expect(mocks.fields.get('Otra duración')?.value).toBe(25);
    mocks.durationChange?.({} as never, 30);
    render();
    expect(mocks.durationValue).toBe(30);
    expect(mocks.fields.get('Otra duración')?.value).toBe('');
  });
  it.each([14, 181, 25.5])('rejects custom duration outside integer bounds: %s', async (duration) => {
    render();
    mocks.fields.get('Otra duración')?.onChange?.({ target: { value: String(duration) } } as never);
    render();
    expect(mocks.fields.get('Otra duración')?.error).toBe(true);
    expect(mocks.buttons.get('Registrar jornada')?.disabled).toBe(true);
    await mocks.submit?.();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each([15, 25, 35, 180])('accepts custom duration %s with bounded capacity', async (duration) => {
    mocks.states[4] = '08:00';
    mocks.states[5] = '12:30';
    render();
    mocks.fields.get('Otra duración')?.onChange?.({ target: { value: String(duration) } } as never);
    render();
    await mocks.submit?.();
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ durationMinutes: duration }));
  });
  it('requires weekdays and an end date for a finite weekly rule, then previews and submits the configuration', async () => {
    render();
    mocks.fields.get('Repetición')?.onChange?.({ target: { value: 'WEEKLY' } } as never);
    expect(render()).toContain('Selecciona la fecha final');
    expect(mocks.buttons.get('Registrar jornada')?.disabled).toBe(true);
    mocks.fields.get('Fecha final')?.onChange?.({ target: { value: '2026-11-30' } } as never);
    expect(render()).toContain('al menos un día');
    mocks.dayChange?.({} as never, [1, 3, 5]);
    expect(render()).toContain('Próximas fechas');
    await mocks.submit?.();
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ recurrenceType: 'WEEKLY', daysOfWeek: [1, 3, 5], endDate: '2026-11-30' }),
    );
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty('occurrenceDates');
  });
  it('supports an open weekly rule and rejects end dates preceding the start date', async () => {
    mocks.states[16] = 'WEEKLY';
    mocks.states[17] = [2, 4];
    mocks.states[19] = '2026-11-01';
    expect(render()).toContain('igual o posterior');
    expect(mocks.buttons.get('Registrar jornada')?.disabled).toBe(true);
    mocks.fields.get('Finalización')?.onChange?.({ target: { value: 'OPEN' } } as never);
    expect(render()).toContain('hasta que la regla sea desactivada');
    expect(mocks.fields.get('Fecha final')?.value).toBe('2026-11-01');
    await mocks.submit?.();
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ daysOfWeek: [2, 4], endDate: null }));
  });
  it('shows one date and no weekday controls in single-date mode', () => {
    const html = render();
    expect(html).toContain('Solo esta fecha');
    expect(html).not.toContain('Días de repetición');
    expect(html).toContain('Próximas fechas');
  });
  it.each([
    [15, 18, 0],
    [20, 13, 10],
    [30, 9, 0],
    [45, 6, 0],
    [60, 4, 30],
  ])('previews capacity for %i-minute consultations', (duration, maximum, unused) => {
    mocks.states[4] = '08:00';
    mocks.states[5] = '12:30';
    mocks.states[13] = duration;
    const html = render();
    expect(html).toContain(`hasta ${maximum} pacientes`);
    expect(html).toContain(`Se generarán ${maximum} cupos de ${duration} minutos.`);
    expect(html).toContain(
      unused ? `Quedarán ${unused} minutos sin utilizar.` : 'Todo el tiempo seleccionado quedará asignado.',
    );
    expect(mocks.icons.get('Aumentar cantidad de pacientes')?.disabled).toBe(true);
    expect(mocks.buttons.get('Registrar jornada')?.disabled).toBe(false);
  });

  it('allows reducing patients and sends only the configuration, with consecutive preview slots', async () => {
    mocks.states[4] = '08:00';
    mocks.states[5] = '12:30';
    mocks.states[14] = 6;
    const html = render();
    expect(html).toContain('Se generarán 6 cupos de 30 minutos.');
    expect(html).toContain('Quedarán 90 minutos sin utilizar.');
    expect(html).toContain('10:30 – 11:00');
    expect(html).not.toContain('11:00 – 11:30');
    await mocks.submit?.();
    expect(mocks.create).toHaveBeenCalledWith({
      idSpecialty: 2,
      date: '2026-11-02',
      startTime: '08:00',
      endTime: '12:30',
      durationMinutes: 30,
      requestedPatients: 6,
    });
  });

  it('clamps a previous quantity when duration or range reduces capacity and announces the adjustment', () => {
    mocks.states[4] = '08:00';
    mocks.states[5] = '12:30';
    mocks.states[14] = 9;
    render();
    mocks.durationChange?.({} as never, 60);
    expect(mocks.states[14]).toBe(4);
    expect(render()).toContain('La cantidad se ajustó al nuevo máximo');
    mocks.fields.get('Hora de fin')?.onChange?.({ target: { value: '09:00' } } as never);
    expect(mocks.states[14]).toBe(1);
    expect(render()).toContain('Se generará 1 cupo de 60 minutos.');
    expect(mocks.icons.get('Disminuir cantidad de pacientes')?.disabled).toBe(true);
  });

  it('uses bounded quantity controls and clears the preview on shift change', () => {
    render();
    mocks.icons.get('Disminuir cantidad de pacientes')?.onClick?.({} as never);
    expect(mocks.states[14]).toBe(1);
    render();
    mocks.icons.get('Aumentar cantidad de pacientes')?.onClick?.({} as never);
    expect(mocks.states[14]).toBe(2);
    mocks.shiftChange?.({} as never, 'Tarde');
    expect(mocks.states[14]).toBeNull();
    expect(render()).not.toContain('Vista previa de cupos');
    expect(mocks.buttons.get('Registrar jornada')?.disabled).toBe(true);
  });

  it('does not submit without duration or when no complete slot fits', async () => {
    mocks.states[13] = null;
    render();
    expect(mocks.buttons.get('Registrar jornada')?.disabled).toBe(true);
    await mocks.submit?.();
    expect(mocks.create).not.toHaveBeenCalled();
    mocks.states[4] = '12:00';
    mocks.states[5] = '12:30';
    mocks.states[13] = 45;
    expect(render()).toContain('No cabe una atención completa');
    expect(mocks.buttons.get('Registrar jornada')?.disabled).toBe(true);
    await mocks.submit?.();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it('keeps a single pressed shift and ignores deselection of the active shift', () => {
    const html = render();
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="Mañana"|aria-label="Mañana"[^>]*aria-pressed="true"/);
    mocks.shiftChange?.({} as never, null);
    expect(mocks.states[12]).toBe('Mañana');
    expect(mocks.states[4]).toBe('09:00');
    expect(mocks.states[5]).toBe('10:00');
  });

  it('updates the date through the date field and disables dependent inputs without a date', () => {
    render();
    mocks.fields.get('Fecha inicial')?.onChange?.({ target: { value: '2026-11-03' } } as never);
    expect(mocks.states[3]).toBe('2026-11-03');
    mocks.states[3] = '';
    render();
    expect(mocks.fields.get('Hora de inicio')?.disabled).toBe(true);
    expect(mocks.fields.get('Hora de fin')?.disabled).toBe(true);
  });
  it.each([
    [
      'Mañana',
      [
        '08:00',
        '08:15',
        '08:30',
        '08:45',
        '09:00',
        '09:15',
        '09:30',
        '09:45',
        '10:00',
        '10:15',
        '10:30',
        '10:45',
        '11:00',
        '11:15',
        '11:30',
        '11:45',
        '12:00',
        '12:15',
      ],
    ],
    [
      'Tarde',
      [
        '14:30',
        '14:45',
        '15:00',
        '15:15',
        '15:30',
        '15:45',
        '16:00',
        '16:15',
        '16:30',
        '16:45',
        '17:00',
        '17:15',
        '17:30',
        '17:45',
        '18:00',
        '18:15',
        '18:30',
        '18:45',
        '19:00',
        '19:15',
      ],
    ],
  ])('offers only quarter-hour starts for %s with no manual time input', (shift, expected) => {
    mocks.states[12] = shift;
    render();
    expect(options('Hora de inicio')).toEqual(expected);
    expect(mocks.fields.get('Hora de inicio')?.select).toBe(true);
    expect(mocks.fields.get('Hora de fin')?.select).toBe(true);
    expect(mocks.fields.get('Hora de inicio')?.type).toBeUndefined();
  });

  it.each([
    ['Mañana', '10:30', ['10:45', '11:00', '11:15', '11:30', '11:45', '12:00', '12:15', '12:30']],
    ['Tarde', '18:30', ['18:45', '19:00', '19:15', '19:30']],
  ])('filters the end dynamically for %s starting at %s', (shift, start, expected) => {
    mocks.states[12] = shift;
    mocks.states[4] = start;
    render();
    expect(options('Hora de fin')).toEqual(expected);
  });

  it('clears both hours when switching shifts and requires a shift before choosing hours', () => {
    render();
    mocks.shiftChange?.({} as never, 'Tarde');
    expect(mocks.states[12]).toBe('Tarde');
    expect(mocks.states[4]).toBe('');
    expect(mocks.states[5]).toBe('');
    render();
    expect(options('Hora de inicio')[0]).toBe('14:30');
    expect(mocks.fields.get('Hora de fin')?.disabled).toBe(true);
    mocks.states[12] = '';
    render();
    expect(mocks.fields.get('Hora de inicio')?.disabled).toBe(true);
    expect(options('Hora de inicio')).toEqual([]);
  });

  it('preserves a valid end and clears it when the new start reaches it', () => {
    render();
    mocks.fields.get('Hora de inicio')?.onChange?.({ target: { value: '09:30' } } as never);
    expect(mocks.states[5]).toBe('10:00');
    render();
    mocks.fields.get('Hora de inicio')?.onChange?.({ target: { value: '10:00' } } as never);
    expect(mocks.states[5]).toBe('');
  });

  it.each([
    ['09:10', '10:00'],
    ['09:00', '10:10'],
  ])('rejects unoffered values %s–%s on submission', async (start, end) => {
    mocks.states[4] = start;
    mocks.states[5] = end;
    render();
    await mocks.submit?.();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(render()).toContain('intervalos de 15 minutos');
  });
  it.each(['2026-11-02', '2026-11-03'])('allows today and future dates: %s', async (date) => {
    mocks.states[3] = date;
    render();
    await mocks.submit?.();
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ date }));
  });

  it('sets a Bolivia calendar-date minimum and rejects yesterday even with a forged submission', async () => {
    vi.setSystemTime(new Date('2026-11-03T02:00:00Z'));
    mocks.states[3] = '2026-11-01';
    expect(render()).toContain('min="2026-11-02"');
    await mocks.submit?.();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(render()).toContain('No se pueden registrar horarios en fechas pasadas.');
    expect(mocks.fields.get('Fecha inicial')?.error).toBe(true);
  });

  it.each([
    ['08:00', '09:00'],
    ['08:00', '12:30'],
    ['11:30', '12:30'],
    ['14:30', '15:00'],
    ['14:30', '19:30'],
    ['18:30', '19:30'],
  ])('accepts same-shift boundaries %s–%s even earlier today', async (start, end) => {
    mocks.states[4] = start;
    mocks.states[5] = end;
    mocks.states[12] = start >= '14:30' ? 'Tarde' : 'Mañana';
    render();
    await mocks.submit?.();
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ startTime: start, endTime: end }));
  });

  it.each([
    ['07:00', '08:00', 'El horario debe estar entre'],
    ['07:30', '10:00', 'El horario debe estar entre'],
    ['12:30', '14:30', 'intervalo de descanso'],
    ['13:00', '14:00', 'intervalo de descanso'],
    ['14:00', '16:00', 'intervalo de descanso'],
    ['19:30', '20:00', 'El horario debe estar entre'],
    ['20:00', '21:00', 'El horario debe estar entre'],
    ['10:00', '15:00', 'intervalo de descanso'],
    ['12:00', '15:00', 'intervalo de descanso'],
    ['11:00', '19:00', 'intervalo de descanso'],
    ['12:00', '14:30', 'intervalo de descanso'],
    ['12:30', '15:00', 'intervalo de descanso'],
    ['10:00', '09:00', 'La hora de inicio debe ser anterior'],
    ['10:00', '10:00', 'La hora de inicio debe ser anterior'],
  ])('rejects manipulated ranges %s–%s before requesting the API', async (start, end, message) => {
    mocks.states[4] = start;
    mocks.states[5] = end;
    render();
    await mocks.submit?.();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(render()).toContain(message);
    expect(mocks.fields.get('Hora de fin')?.error).toBe(true);
  });

  it('offers only valid minute values and limits the end to the selected shift', () => {
    const html = render();
    expect(html).toContain('Horarios permitidos: 08:00–12:30 y 14:30–19:30.');
    for (const time of ['07:00', '13:00', '14:00', '20:00']) expect(html).not.toContain(`value="${time}"`);
    // The morning selection offers no afternoon continuation.
    expect(mocks.fields.get('Hora de fin')?.select).toBe(true);
    const end = renderToStaticMarkup(<>{mocks.fields.get('Hora de fin')?.children}</>);
    expect(end).toContain('value="12:30"');
    expect(end).not.toContain('value="14:30"');
    expect(end).not.toContain('value="09:00"');
  });

  it('clears an incompatible end when start changes shift and disables end until a start is chosen', () => {
    render();
    mocks.fields.get('Hora de inicio')?.onChange?.({ target: { value: '14:30' } } as never);
    expect(mocks.states[4]).toBe('14:30');
    expect(mocks.states[5]).toBe('');
    mocks.states[4] = '';
    render();
    expect(mocks.fields.get('Hora de fin')?.disabled).toBe(true);
  });
  it('hides registration for users without permission', () => {
    mocks.authorized = false;
    expect(render()).toContain('No tienes permiso');
    expect(mocks.submit).toBeNull();
  });
  it('shows full weekday names and keeps multiple selection with toggling', () => {
    mocks.states[16] = 'WEEKLY';
    const html = render();
    for (const day of ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'])
      expect(html).toContain(`>${day}</button>`);
    mocks.dayChange?.({} as never, [1, 3, 5]);
    render();
    expect(mocks.states[17]).toEqual([1, 3, 5]);
    mocks.dayChange?.({} as never, [1, 5]);
    expect(mocks.states[17]).toEqual([1, 5]);
  });
  it('shares the end calendar minimum, clears an invalid end after start changes, and bounds preview', () => {
    mocks.states[16] = 'WEEKLY';
    mocks.states[17] = [1, 3, 5];
    mocks.states[19] = '2026-11-06';
    expect(render()).toContain('vie, 6 nov 2026');
    expect(mocks.fields.get('Fecha final')?.slotProps?.htmlInput).toEqual({ min: '2026-11-02' });
    mocks.fields.get('Fecha final')?.onChange?.({ target: { value: '2026-11-04' } } as never);
    expect(render()).not.toContain('vie, 6 nov 2026');
    mocks.fields.get('Fecha inicial')?.onChange?.({ target: { value: '2026-11-05' } } as never);
    expect(mocks.states[19]).toBe('');
    expect(render()).toContain('Selecciona la fecha final.');
    expect(mocks.buttons.get('Registrar jornada')?.disabled).toBe(true);
    mocks.fields.get('Finalización')?.onChange?.({ target: { value: 'OPEN' } } as never);
    expect(render()).not.toContain('label>Fecha final');
  });
  it('shows loading, blocks duplicate submissions and resets only after confirmed creation', async () => {
    let resolve!: () => void;
    mocks.create.mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    render();
    const submit = mocks.submit!;
    const pending = submit();
    await submit();
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.states[3]).toBe('2026-11-02');
    expect(mocks.states[9]).toBe('');
    expect(render()).toContain('Registrando jornada');
    expect(mocks.buttons.get('Guardando…')?.disabled).toBe(true);
    resolve();
    await pending;
    const html = render();
    expect(html).toContain('Jornada registrada correctamente.');
    expect(html).not.toContain('Vista previa de cupos');
    expect(mocks.states[3]).toBe('');
    expect(mocks.states[7]).toBe(false);
    expect(mocks.snackbar?.autoHideDuration).toBe(6000);
    expect(mocks.snackbar?.open).toBe(true);
  });
  it('confirms recurrent creation and preserves inputs on a conflict without success', async () => {
    mocks.states[16] = 'WEEKLY';
    mocks.states[17] = [1, 3, 5];
    mocks.states[18] = 'OPEN';
    mocks.create.mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { message: 'La jornada se solapa con una regla recurrente activa del médico.' } },
    });
    render();
    await mocks.submit?.();
    expect(render()).toContain('La jornada se solapa');
    expect(mocks.states[3]).toBe('2026-11-02');
    expect(mocks.states[17]).toEqual([1, 3, 5]);
    expect(mocks.snackbar?.open).toBe(false);
    await mocks.submit?.();
    expect(render()).toContain('Jornada recurrente registrada correctamente.');
    expect(mocks.states[16]).toBe('ONCE');
    expect(mocks.states[17]).toEqual([]);
  });
  it('submits own schedule and displays success', async () => {
    render();
    await mocks.submit?.();
    expect(mocks.create).toHaveBeenCalledWith({
      idSpecialty: 2,
      date: '2026-11-02',
      startTime: '09:00',
      endTime: '10:00',
      durationMinutes: 30,
      requestedPatients: 2,
    });
    expect(render()).toContain('Jornada registrada correctamente');
  });
  it('rejects reversed times before contacting the API', async () => {
    mocks.states[4] = '11:00';
    render();
    await mocks.submit?.();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(render()).toContain('La hora de inicio debe ser anterior');
  });
  it('replaces an internal server error with a useful retry message and preserves the workday', async () => {
    mocks.create.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 500, data: { message: 'Internal server error' } },
    });
    render();
    await mocks.submit?.();
    const html = render();
    expect(html).toContain('No fue posible registrar la jornada. Intenta nuevamente.');
    expect(html).not.toContain('Internal server error');
    expect(mocks.states[3]).toBe('2026-11-02');
    expect(mocks.states[4]).toBe('09:00');
    expect(mocks.snackbar?.open).toBe(false);
  });
  it('displays API overlap errors', async () => {
    mocks.create.mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { message: 'El horario se solapa con otro bloque activo del médico' } },
    });
    render();
    await mocks.submit?.();
    expect(render()).toContain('El horario se solapa');
  });
  it('shows a warning without a form for a past schedule', () => {
    expect(
      render({
        idSchedule: 9,
        idDoctor: 3,
        idSpecialty: 2,
        date: '2026-11-01',
        startTime: '09:00',
        endTime: '10:00',
        isActive: true,
        version: 1,
      }),
    ).toContain('No se pueden modificar horarios cuya fecha ya pasó.');
    expect(mocks.submit).toBeNull();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it('shows current values and submits a versioned modification using the existing form', async () => {
    const schedule = {
      idSchedule: 9,
      idDoctor: 3,
      idSpecialty: 2,
      specialtyName: 'Cardiología',
      date: '2026-11-02',
      startTime: '09:00',
      endTime: '10:00',
      isActive: true,
      version: 4,
    };
    mocks.states[11] = false;
    expect(render(schedule)).toContain('Valores actuales');
    await mocks.submit?.();
    expect(mocks.update).toHaveBeenCalledWith(9, {
      idSpecialty: 2,
      date: '2026-11-02',
      startTime: '09:00',
      endTime: '10:00',
      isActive: false,
      expectedVersion: 4,
    });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(render(schedule)).toContain('Horario modificado correctamente');
  });
  it('displays version conflict errors without silently overwriting changes', async () => {
    const schedule = {
      idSchedule: 9,
      idDoctor: 3,
      idSpecialty: 2,
      date: '2026-11-02',
      startTime: '09:00',
      endTime: '10:00',
      isActive: true,
      version: 1,
    };
    mocks.update.mockRejectedValueOnce({
      isAxiosError: true,
      response: { data: { message: 'El horario cambió. Recarga sus valores antes de modificarlo' } },
    });
    render(schedule);
    await mocks.submit?.();
    expect(render(schedule)).toContain('El horario cambió');
    expect(mocks.update).toHaveBeenCalledTimes(1);
  });
});
