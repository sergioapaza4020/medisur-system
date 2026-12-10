'use client';

import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';

import { Box, Button, IconButton, InputAdornment, Popover, Stack, TextField, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import ChevronLeft from '@mui/icons-material/ChevronLeft';
import ChevronRight from '@mui/icons-material/ChevronRight';

import { displayDate, monthDates, moveMonth } from './availabilityDates';
import { PAST_SCHEDULE_DATE_ERROR } from '@/utils/scheduleRegistration';

export default function ScheduleDateField({
  value,
  today,
  disabled,
  onChange,
  id = 'schedule-date',
  label = 'Fecha de atención',
  minDate = today,
  helperText = 'Fecha de atención en Bolivia. Puedes elegir hoy o una fecha futura.',
  minDateError = PAST_SCHEDULE_DATE_ERROR,
}: {
  id?: string;
  label?: string;
  minDate?: string;
  helperText?: string;
  minDateError?: string;
  value: string;
  today: string;
  disabled: boolean;
  onChange: (date: string) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [month, setMonth] = useState((value || today).slice(0, 7));
  const [focused, setFocused] = useState(value || today);
  const dayButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const open = Boolean(anchor) && !disabled;
  const past = Boolean(value && value < minDate);
  const { days, offset } = monthDates(month);

  useEffect(() => {
    if (open) dayButtons.current[focused]?.focus();
  }, [open, focused, month]);

  function showCalendar(target: HTMLElement) {
    const date = value && value >= minDate ? value : minDate;
    setMonth(date.slice(0, 7));
    setFocused(date);
    setAnchor(target);
  }

  function navigateMonth(delta: number) {
    const nextMonth = moveMonth(month, delta);
    const day = Math.min(Number(focused.slice(8)), monthDates(nextMonth).days);
    const next = `${nextMonth}-${String(day).padStart(2, '0')}`;
    setMonth(nextMonth);
    setFocused(next < minDate ? minDate : next);
  }

  function dayKey(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      const delta = event.key === 'PageUp' ? -1 : 1;
      if ((delta < 0 && month <= minDate.slice(0, 7)) || (delta > 0 && month === '9999-12')) return;
      navigateMonth(delta);
      return;
    }
    const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -weekday,
      End: 6 - weekday,
    };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const nextDate = new Date(`${date}T12:00:00Z`);
    nextDate.setUTCDate(nextDate.getUTCDate() + offsets[event.key]);
    if (nextDate.getUTCFullYear() > 9999) return;
    const next = nextDate.toISOString().slice(0, 10);
    const allowed = next < minDate ? minDate : next;
    setMonth(allowed.slice(0, 7));
    setFocused(allowed);
  }

  return (
    <>
      <TextField
        id={id}
        label={label}
        fullWidth
        required
        value={value ? displayDate(value, { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''}
        placeholder='Selecciona una fecha'
        disabled={disabled}
        error={past}
        helperText={past ? minDateError : helperText}
        onClick={(event: MouseEvent<HTMLDivElement>) => {
          if (!disabled) showCalendar(event.currentTarget);
        }}
        slotProps={{
          inputLabel: { shrink: true },
          htmlInput: {
            readOnly: true,
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': open ? `${id}-calendar` : undefined,
            onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
              if (['Enter', ' ', 'ArrowDown'].includes(event.key)) {
                event.preventDefault();
                showCalendar(event.currentTarget);
              }
            },
          },
          input: {
            sx: { borderRadius: 2 },
            endAdornment: (
              <InputAdornment position='end'>
                <IconButton
                  aria-label={
                    id === 'schedule-date'
                      ? 'Abrir calendario de atención'
                      : `Abrir calendario de ${label.toLowerCase()}`
                  }
                  disabled={disabled}
                  edge='end'
                  onClick={(event) => {
                    event.stopPropagation();
                    showCalendar(event.currentTarget);
                  }}
                >
                  <CalendarMonthOutlined color='primary' />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />
      <Popover
        open={open}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        marginThreshold={12}
        slotProps={{
          transition: { onEntered: () => dayButtons.current[focused]?.focus() },
          paper: {
            id: `${id}-calendar`,
            role: 'dialog',
            'aria-label': `Elegir ${label.toLowerCase()}`,
            sx: {
              mt: 1,
              p: 2,
              width: 344,
              maxWidth: 'calc(100vw - 24px)',
              borderRadius: 2,
              border: 1,
              borderColor: 'divider',
              bgcolor: 'background.paper',
              color: 'text.primary',
            },
          },
        }}
      >
        <Stack spacing={2}>
          <Stack direction='row' alignItems='center' justifyContent='space-between'>
            <IconButton
              aria-label='Mes anterior'
              disabled={month <= minDate.slice(0, 7)}
              onClick={() => navigateMonth(-1)}
              sx={{ width: 44, height: 44 }}
            >
              <ChevronLeft />
            </IconButton>
            <Typography variant='subtitle1' fontWeight={600} aria-live='polite'>
              {displayDate(`${month}-01`, { month: 'long', year: 'numeric' })}
            </Typography>
            <IconButton
              aria-label='Mes siguiente'
              disabled={month === '9999-12'}
              onClick={() => navigateMonth(1)}
              sx={{ width: 44, height: 44 }}
            >
              <ChevronRight />
            </IconButton>
          </Stack>
          <Box
            role='group'
            aria-label='Días del mes'
            sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.5 }}
          >
            {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day) => (
              <Typography key={day} align='center' variant='body2' color='text.secondary' sx={{ pb: 1 }}>
                {day}
              </Typography>
            ))}
            {Array.from({ length: offset }, (_, index) => (
              <Box key={`offset-${index}`} />
            ))}
            {Array.from({ length: days }, (_, index) => {
              const date = `${month}-${String(index + 1).padStart(2, '0')}`;
              const selected = value === date;
              const isToday = today === date;
              return (
                <Button
                  key={date}
                  ref={(node) => {
                    dayButtons.current[date] = node;
                  }}
                  disabled={date < minDate || disabled}
                  tabIndex={focused === date ? 0 : -1}
                  aria-pressed={selected}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={`${displayDate(date, { day: 'numeric', month: 'long', year: 'numeric' })}${isToday ? ', hoy' : ''}${date < minDate ? (minDate === today ? ', fecha pasada' : ', anterior a la fecha inicial') : ''}`}
                  variant={selected ? 'contained' : 'text'}
                  onKeyDown={(event) => dayKey(event, date)}
                  onClick={() => {
                    if (date >= minDate && !disabled) {
                      onChange(date);
                      setAnchor(null);
                    }
                  }}
                  sx={(theme) => ({
                    minWidth: 0,
                    minHeight: 40,
                    p: 0.5,
                    borderRadius: 1.5,
                    border: '1px solid',
                    borderColor: isToday ? 'primary.main' : 'transparent',
                    color: selected ? 'primary.contrastText' : 'text.primary',
                    '&:hover': { bgcolor: selected ? 'primary.dark' : alpha(theme.palette.primary.main, 0.08) },
                    '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                    '&.Mui-disabled': { color: 'text.disabled', bgcolor: 'transparent' },
                  })}
                >
                  {index + 1}
                </Button>
              );
            })}
          </Box>
          <Typography variant='caption' color='text.secondary'>
            Hoy: borde · Fecha seleccionada: fondo resaltado
          </Typography>
        </Stack>
      </Popover>
    </>
  );
}
