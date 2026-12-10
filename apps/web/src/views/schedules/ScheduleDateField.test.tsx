import type { ComponentProps } from 'react';

import type * as ReactModule from 'react';

import type * as MuiModule from '@mui/material';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ScheduleDateField from './ScheduleDateField';

const mocks = vi.hoisted(() => ({
  index: 0,
  states: [] as unknown[],
  buttons: new Map<string, ComponentProps<typeof MuiModule.Button>>(),
  icons: new Map<string, ComponentProps<typeof MuiModule.IconButton>>(),
  field: null as ComponentProps<typeof MuiModule.TextField> | null,
  close: null as (() => void) | null,
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useEffect: vi.fn(),
  useState: (initial: unknown) => {
    const index = mocks.index++;
    if (index >= 3) return [initial, vi.fn()];
    if (!(index in mocks.states)) mocks.states[index] = initial;
    return [
      mocks.states[index],
      (value: unknown) => {
        mocks.states[index] = value;
      },
    ];
  },
}));
vi.mock('@mui/material', async (original) => {
  const actual = await original<typeof MuiModule>();
  return {
    ...actual,
    Popover: (props: ComponentProps<typeof actual.Popover>) => {
      mocks.close = props.onClose as () => void;
      return props.open ? <div role='dialog'>{props.children}</div> : null;
    },
    Button: (props: ComponentProps<typeof actual.Button>) => {
      mocks.buttons.set(String(props['aria-label']), props);
      return <actual.Button {...props} />;
    },
    IconButton: (props: ComponentProps<typeof actual.IconButton>) => {
      mocks.icons.set(String(props['aria-label']), props);
      return <actual.IconButton {...props} />;
    },
    TextField: (props: ComponentProps<typeof actual.TextField>) => {
      mocks.field = props;
      return <actual.TextField {...props} />;
    },
  };
});
const onChange = vi.fn();
function render(value = '2026-11-03', disabled = false, extra: Partial<ComponentProps<typeof ScheduleDateField>> = {}) {
  mocks.index = 0;
  mocks.buttons.clear();
  mocks.icons.clear();
  return renderToStaticMarkup(
    <ScheduleDateField value={value} today='2026-11-02' disabled={disabled} onChange={onChange} {...extra} />,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.states = [{}, '2026-11', '2026-11-03'];
});

describe('Schedule date field', () => {
  it('formats the civil date in Spanish and gives the field an accessible calendar trigger', () => {
    const html = render();
    expect(html).toContain('03/11/2026');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('Abrir calendario de atención');
    expect(html).toContain('noviembre de 2026');
    for (const day of ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']) expect(html).toContain(day);
  });
  it('distinguishes today from the selected date and keeps past days disabled', () => {
    render();
    const yesterday = mocks.buttons.get('1 de noviembre de 2026, fecha pasada');
    expect(yesterday?.disabled).toBe(true);
    expect(mocks.buttons.get('2 de noviembre de 2026, hoy')?.['aria-current']).toBe('date');
    expect(mocks.buttons.get('2 de noviembre de 2026, hoy')?.['aria-pressed']).toBe(false);
    expect(mocks.buttons.get('3 de noviembre de 2026')?.['aria-pressed']).toBe(true);
    yesterday?.onClick?.({} as never);
    expect(onChange).not.toHaveBeenCalled();
  });
  it.each(['2 de noviembre de 2026, hoy', '3 de noviembre de 2026'])('selects today and future dates: %s', (label) => {
    render();
    mocks.buttons.get(label)?.onClick?.({} as never);
    expect(onChange).toHaveBeenCalledWith(label.startsWith('2 ') ? '2026-11-02' : '2026-11-03');
    expect(mocks.states[0]).toBeNull();
  });
  it('navigates month headers and prevents navigating before the current month', () => {
    render();
    expect(mocks.icons.get('Mes anterior')?.disabled).toBe(true);
    mocks.icons.get('Mes siguiente')?.onClick?.({} as never);
    expect(render()).toContain('diciembre de 2026');
    expect(mocks.icons.get('Mes anterior')?.disabled).toBe(false);
    mocks.icons.get('Mes anterior')?.onClick?.({} as never);
    expect(mocks.states[1]).toBe('2026-11');
  });
  it('supports arrow and page navigation without moving into past dates', () => {
    render();
    const key = (label: string, value: string) =>
      mocks.buttons.get(label)?.onKeyDown?.({ key: value, preventDefault: vi.fn() } as never);
    key('2 de noviembre de 2026, hoy', 'ArrowLeft');
    expect(mocks.states[2]).toBe('2026-11-02');
    key('3 de noviembre de 2026', 'ArrowRight');
    expect(mocks.states[2]).toBe('2026-11-04');
    key('3 de noviembre de 2026', 'PageDown');
    expect(mocks.states[1]).toBe('2026-12');
  });
  it('opens on the selected civil date and supports closing without changing it', () => {
    mocks.states[0] = null;
    render();
    const target = {};
    mocks.icons
      .get('Abrir calendario de atención')
      ?.onClick?.({ currentTarget: target, stopPropagation: vi.fn() } as never);
    expect(mocks.states[0]).toBe(target);
    expect(mocks.states[2]).toBe('2026-11-03');
    render();
    mocks.close?.();
    expect(mocks.states[0]).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
  it('reuses the calendar for the final date and blocks dates before the start', () => {
    const props = { id: 'schedule-recurrence-end', label: 'Fecha final', minDate: '2026-11-10' };
    const html = render('2026-11-12', false, props);
    expect(html).toContain('Fecha final');
    expect(html).toContain('Abrir calendario de fecha final');
    const invalid = mocks.buttons.get('9 de noviembre de 2026, anterior a la fecha inicial');
    expect(invalid?.disabled).toBe(true);
    invalid?.onClick?.({} as never);
    expect(onChange).not.toHaveBeenCalled();
    mocks.buttons.get('10 de noviembre de 2026')?.onClick?.({} as never);
    expect(onChange).toHaveBeenCalledWith('2026-11-10');
    mocks.states[0] = {};
    render('2026-11-12', false, props);
    mocks.buttons.get('10 de noviembre de 2026')?.onKeyDown?.({ key: 'ArrowLeft', preventDefault: vi.fn() } as never);
    expect(mocks.states[2]).toBe('2026-11-10');
  });
  it('opens an empty final date on its minimum month', () => {
    mocks.states[0] = null;
    render('', false, { id: 'schedule-recurrence-end', label: 'Fecha final', minDate: '2026-12-15' });
    mocks.icons
      .get('Abrir calendario de fecha final')
      ?.onClick?.({ currentTarget: {}, stopPropagation: vi.fn() } as never);
    expect(mocks.states[1]).toBe('2026-12');
    expect(mocks.states[2]).toBe('2026-12-15');
  });
  it('keeps the calendar closed while saving', () => {
    expect(render('2026-11-03', true)).not.toContain('role="dialog"');
    expect(mocks.field?.disabled).toBe(true);
  });
});
