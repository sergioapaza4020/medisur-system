import {
  Alert,
  FormLabel,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  Chip,
} from '@mui/material';

import { WEEK_DAYS } from '@/utils/scheduleRecurrence';
import type { RecurrenceType } from '@/utils/scheduleRecurrence';
import { boliviaToday, displayDate } from './availabilityDates';
import ScheduleDateField from './ScheduleDateField';

export default function ScheduleRecurrenceFields({
  type,
  days,
  endMode,
  endDate,
  startDate,
  disabled,
  error,
  onType,
  onDays,
  onEndMode,
  onEndDate,
}: {
  type: RecurrenceType;
  days: number[];
  endMode: 'UNTIL' | 'OPEN';
  endDate: string;
  startDate: string;
  disabled: boolean;
  error: string | null;
  onType: (type: RecurrenceType) => void;
  onDays: (days: number[]) => void;
  onEndMode: (mode: 'UNTIL' | 'OPEN') => void;
  onEndDate: (date: string) => void;
}) {
  return (
    <Stack spacing={2}>
      <Typography variant='h6'>4. Repetición</Typography>
      <TextField
        select
        fullWidth
        label='Repetición'
        value={type}
        disabled={disabled}
        onChange={(event) => onType(event.target.value as RecurrenceType)}
      >
        <MenuItem value='ONCE'>Solo esta fecha</MenuItem>
        <MenuItem value='WEEKLY'>Semanal</MenuItem>
      </TextField>
      {type === 'WEEKLY' && (
        <>
          <FormLabel id='recurrence-days-label'>Días de repetición</FormLabel>
          <ToggleButtonGroup
            color='primary'
            value={days}
            aria-labelledby='recurrence-days-label'
            disabled={disabled}
            onChange={(_, value: number[]) => onDays(value)}
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 1,
              '& .MuiToggleButtonGroup-grouped, & .MuiToggleButtonGroup-grouped:not(:first-of-type)': {
                m: 0,
                border: 1,
                borderColor: 'divider',
                borderRadius: 1.5,
                minWidth: 44,
                px: 2,
                textTransform: 'none',
                '&.Mui-selected': { borderColor: 'primary.main', fontWeight: 600 },
                '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                minHeight: 44,
              },
            }}
          >
            {WEEK_DAYS.map((day) => (
              <ToggleButton key={day.value} value={day.value} aria-label={day.name}>
                {day.name}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <TextField
            select
            fullWidth
            label='Finalización'
            value={endMode}
            disabled={disabled}
            onChange={(event) => onEndMode(event.target.value as 'UNTIL' | 'OPEN')}
          >
            <MenuItem value='UNTIL'>Hasta una fecha</MenuItem>
            <MenuItem value='OPEN'>Sin fecha de finalización</MenuItem>
          </TextField>
          {endMode === 'UNTIL' ? (
            <ScheduleDateField
              id='schedule-recurrence-end'
              label='Fecha final'
              value={endDate}
              today={boliviaToday()}
              minDate={startDate || boliviaToday()}
              disabled={disabled}
              helperText='Elige una fecha igual o posterior a la fecha inicial.'
              minDateError='La fecha final debe ser igual o posterior a la fecha inicial.'
              onChange={onEndDate}
            />
          ) : (
            <Alert severity='info'>Esta jornada se repetirá semanalmente hasta que la regla sea desactivada.</Alert>
          )}
        </>
      )}
      {error && !disabled && <Alert severity='warning'>{error}</Alert>}
    </Stack>
  );
}

export function OccurrencePreview({
  dates,
  type,
  days,
  startDate,
  endDate,
}: {
  dates: string[];
  type: RecurrenceType;
  days: number[];
  startDate: string;
  endDate: string | null;
}) {
  return (
    <Stack spacing={1.5}>
      <Typography variant='h6'>Próximas fechas</Typography>
      <Typography variant='body2'>
        Repetición:{' '}
        {type === 'ONCE'
          ? 'Solo esta fecha'
          : WEEK_DAYS.filter((day) => days.includes(day.value))
              .map((day) => day.name)
              .join(', ')}
      </Typography>
      <Typography variant='body2' color='text.secondary'>
        Desde: {startDate.split('-').reverse().join('/')} · Hasta:{' '}
        {type === 'ONCE'
          ? startDate.split('-').reverse().join('/')
          : endDate
            ? endDate.split('-').reverse().join('/')
            : 'Sin fecha final'}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} flexWrap='wrap' useFlexGap spacing={1}>
        {dates.map((date) => (
          <Chip
            key={date}
            variant='outlined'
            label={displayDate(date, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          />
        ))}
      </Stack>
    </Stack>
  );
}
