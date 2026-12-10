'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Checkbox,
  FormControlLabel,
  FormLabel,
  InputAdornment,
  MenuItem,
  Stack,
  Snackbar,
  TextField,
  Typography,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import type { Theme } from '@mui/material/styles';
import AccessTimeOutlined from '@mui/icons-material/AccessTimeOutlined';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import WbSunnyOutlined from '@mui/icons-material/WbSunnyOutlined';
import WbTwilightOutlined from '@mui/icons-material/WbTwilightOutlined';

import { useAuth } from '@/components/auth/AuthGuard';
import ListPagination from '@/components/pagination/ListPagination';
import { schedulesService } from '@/services/schedules/schedulesService';
import type { Schedule, ScheduleSpecialties } from '@/services/schedules/schedulesService';
import type { PaginationQuery } from '@/types/pagination';
import { getApiErrorMessage } from '@/utils/http/getApiErrorMessage';
import { boliviaToday, isPastScheduleDate, PAST_SCHEDULE_EDIT_MESSAGE } from './availabilityDates';
import ScheduleDateField from './ScheduleDateField';
import WorkdayConfiguration from './WorkdayConfiguration';
import ScheduleRecurrenceFields, { OccurrencePreview } from './ScheduleRecurrenceFields';
import { occurrenceDates, recurrenceError } from '@/utils/scheduleRecurrence';
import type { RecurrenceType } from '@/utils/scheduleRecurrence';
import {
  SCHEDULE_HOURS_HELP,
  SCHEDULE_SHIFTS,
  scheduleRegistrationError,
  scheduleTimeError,
  scheduleTimeOptions,
  workdayPlan,
} from '@/utils/scheduleRegistration';

const timeMenuProps = {
  slotProps: {
    paper: {
      sx: (theme: Theme) => ({
        maxHeight: 280,
        mt: 1,
        borderRadius: 2,
        border: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
        '& .MuiMenuItem-root': {
          minHeight: 44,
          py: 1.25,
          fontVariantNumeric: 'tabular-nums',
          '&:hover, &.Mui-focusVisible': { bgcolor: alpha(theme.palette.primary.main, 0.08) },
          '&.Mui-selected': {
            color: 'primary.main',
            fontWeight: 600,
            bgcolor: alpha(theme.palette.primary.main, 0.12),
          },
        },
      }),
    },
  },
};

export default function ScheduleRegistration({
  schedule,
  onSaved,
  onCancel,
}: {
  schedule?: Schedule;
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const { hasPermission } = useAuth();
  const authorized = hasPermission(schedule ? 'schedule.update' : 'schedule.create');
  const [query, setQuery] = useState<PaginationQuery>({ page: 1, limit: 10 });
  const [specialties, setSpecialties] = useState<ScheduleSpecialties | null>(null);
  const [idSpecialty, setIdSpecialty] = useState(schedule ? String(schedule.idSpecialty) : '');
  const [date, setDate] = useState(schedule?.date ?? '');
  const [startTime, setStartTime] = useState(schedule?.startTime.slice(0, 5) ?? '');
  const [endTime, setEndTime] = useState(schedule?.endTime.slice(0, 5) ?? '');
  const [completed, setCompleted] = useState<{ query: PaginationQuery; refresh: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [isActive, setIsActive] = useState(schedule?.isActive ?? true);
  const [shift, setShift] = useState('');
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);
  const [requestedPatients, setRequestedPatients] = useState<number | null>(null);
  const [patientAdjustment, setPatientAdjustment] = useState('');
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>('ONCE');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([]);
  const [endMode, setEndMode] = useState<'UNTIL' | 'OPEN'>('UNTIL');
  const [endDate, setEndDate] = useState('');
  const [customDuration, setCustomDuration] = useState(false);
  const saving = useRef(false);
  const loading = completed?.query !== query || completed?.refresh !== refresh;
  const today = boliviaToday();
  const pastDate = !schedule && Boolean(date && date < today);
  const timeError = !schedule && startTime && endTime ? scheduleTimeError(startTime, endTime) : null;
  const validRange =
    !schedule &&
    Boolean(
      date &&
      !pastDate &&
      scheduleTimeOptions(shift).includes(startTime) &&
      scheduleTimeOptions(shift, startTime).includes(endTime),
    );
  const capacity = validRange && durationMinutes ? workdayPlan(startTime, endTime, durationMinutes) : null;
  const patients =
    requestedPatients === null ? (capacity?.maxCapacity ?? 0) : Math.min(requestedPatients, capacity?.maxCapacity ?? 0);
  const preview = validRange && durationMinutes ? workdayPlan(startTime, endTime, durationMinutes, patients) : null;
  const recurrence = {
    date,
    recurrenceType,
    daysOfWeek: recurrenceType === 'WEEKLY' ? daysOfWeek : undefined,
    endDate: recurrenceType === 'WEEKLY' && endMode === 'UNTIL' ? endDate : null,
  };
  const repeatError =
    recurrenceType === 'WEEKLY' && endMode === 'UNTIL' && !endDate
      ? 'Selecciona la fecha final.'
      : recurrenceError(recurrence);
  const nextDates = date && !repeatError ? occurrenceDates(recurrence) : [];

  function reconcilePatients(start: string, end: string, duration: number | null) {
    const max = duration ? workdayPlan(start, end, duration).maxCapacity : 0;
    if (patients > max) {
      setRequestedPatients(max > 0 ? max : null);
      setPatientAdjustment(
        max > 0
          ? 'La cantidad se ajustó al nuevo máximo del horario.'
          : 'Selecciona un rango y una duración para calcular los cupos.',
      );
    } else setPatientAdjustment('');
  }

  useEffect(() => {
    if (!authorized) return;
    let active = true;
    schedulesService
      .specialties(query, !!schedule)
      .then((result) => {
        if (active) {
          setSpecialties(result);
          setError('');
        }
      })
      .catch((cause) => {
        if (active) {
          setSpecialties(null);
          setError(getApiErrorMessage(cause));
        }
      })
      .finally(() => {
        if (active) setCompleted({ query, refresh });
      });
    return () => {
      active = false;
    };
  }, [authorized, query, refresh, schedule]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!authorized || saving.current || loading || !specialties) return;
    if (schedule && isPastScheduleDate(schedule.date)) {
      setError(PAST_SCHEDULE_EDIT_MESSAGE);
      return;
    }
    setError('');
    setSuccess('');
    const retainingSpecialty = schedule && Number(idSpecialty) === schedule.idSpecialty;
    if (
      (!retainingSpecialty && !specialties.data.some((item) => item.idSpecialty === Number(idSpecialty))) ||
      !date ||
      !startTime ||
      !endTime
    ) {
      setError('Completa la fecha, especialidad y horas del horario');
      return;
    }
    const validationError = schedule
      ? startTime >= endTime && 'La hora de inicio debe ser anterior a la hora de fin'
      : scheduleRegistrationError(date, startTime, endTime, boliviaToday());
    if (validationError) {
      setError(validationError);
      return;
    }
    if (
      !schedule &&
      (!scheduleTimeOptions(shift).includes(startTime) || !scheduleTimeOptions(shift, startTime).includes(endTime))
    ) {
      setError('Selecciona un turno y horas válidas en intervalos de 15 minutos.');
      return;
    }
    if (!schedule && (!preview || preview.error || !durationMinutes || patients < 1)) {
      setError(preview?.error || 'Selecciona duración y cantidad de pacientes para registrar la jornada.');
      return;
    }
    if (!schedule && repeatError) {
      setError(repeatError);
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const dto = { idSpecialty: Number(idSpecialty), date, startTime, endTime };
      if (schedule) {
        await schedulesService.update(schedule.idSchedule, { ...dto, isActive, expectedVersion: schedule.version });
        setSuccess('Horario modificado correctamente');
        onSaved?.();
      } else {
        await schedulesService.createWorkday({
          ...dto,
          durationMinutes: durationMinutes!,
          requestedPatients: patients,
          ...(recurrenceType === 'WEEKLY'
            ? { recurrenceType, daysOfWeek, endDate: endMode === 'UNTIL' ? endDate : null }
            : {}),
        });
        setSuccess(
          recurrenceType === 'WEEKLY'
            ? 'Jornada recurrente registrada correctamente.'
            : 'Jornada registrada correctamente.',
        );
        setDate('');
        setShift('');
        setDurationMinutes(null);
        setCustomDuration(false);
        setRecurrenceType('ONCE');
        setDaysOfWeek([]);
        setEndMode('UNTIL');
        setEndDate('');
        setStartTime('');
        setEndTime('');
        setRequestedPatients(null);
        setPatientAdjustment('');
      }
    } catch (cause) {
      const message = getApiErrorMessage(cause);
      setError(
        !schedule && ['internal server error', 'ha ocurrido un error inesperado'].includes(message.toLowerCase())
          ? 'No fue posible registrar la jornada. Intenta nuevamente.'
          : message,
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (!authorized) return <Alert severity='warning'>No tienes permiso para gestionar este horario.</Alert>;
  if (schedule && isPastScheduleDate(schedule.date, today)) {
    return (
      <Alert severity='warning' action={onCancel && <Button onClick={onCancel}>Volver</Button>}>
        {PAST_SCHEDULE_EDIT_MESSAGE}
      </Alert>
    );
  }
  return (
    <Card>
      <CardContent>
        <Box component='form' onSubmit={save}>
          <Stack spacing={3}>
            <Typography variant='h5'>
              {schedule ? 'Modificar mi horario de atención' : 'Configurar jornada de atención'}
            </Typography>
            {schedule && (
              <Alert severity='info'>
                Valores actuales: {schedule.date}, {schedule.startTime.slice(0, 5)}–{schedule.endTime.slice(0, 5)},{' '}
                {schedule.specialtyName ?? schedule.idSpecialty}, {schedule.isActive ? 'Activo' : 'Inactivo'}. Los
                cambios conservarán el historial.
              </Alert>
            )}
            <Typography>Las fechas y horas corresponden a Bolivia (America/La_Paz).</Typography>
            {loading ? (
              <CircularProgress aria-label='Cargando especialidades' />
            ) : specialties ? (
              <>
                <TextField
                  select
                  required
                  label='Especialidad'
                  value={idSpecialty}
                  disabled={busy}
                  onChange={(event) => setIdSpecialty(event.target.value)}
                >
                  {schedule && !specialties.data.some((item) => item.idSpecialty === schedule.idSpecialty) && (
                    <MenuItem value={schedule.idSpecialty}>
                      {schedule.specialtyName ?? `Especialidad ${schedule.idSpecialty}`} (actual)
                    </MenuItem>
                  )}
                  {specialties.data.map((item) => (
                    <MenuItem key={item.idSpecialty} value={item.idSpecialty}>
                      {item.name}
                    </MenuItem>
                  ))}
                </TextField>
                {specialties.meta.total === 0 && <Typography>No tienes especialidades activas asignadas.</Typography>}
                <ListPagination
                  query={query}
                  meta={specialties.meta}
                  disabled={busy}
                  onChange={(pagination) => {
                    setIdSpecialty('');
                    setQuery(pagination);
                  }}
                  labelRowsPerPage='Especialidades por página'
                />
              </>
            ) : (
              <Button onClick={() => setRefresh((value) => value + 1)}>Reintentar</Button>
            )}
            {schedule ? (
              <>
                <TextField
                  id='schedule-date'
                  required
                  label='Fecha de atención'
                  type='date'
                  value={date}
                  disabled={busy}
                  slotProps={{ inputLabel: { shrink: true } }}
                  onChange={(event) => setDate(event.target.value)}
                />
                <TextField
                  id='schedule-start'
                  required
                  label='Hora de inicio'
                  type='time'
                  value={startTime}
                  disabled={busy}
                  slotProps={{ inputLabel: { shrink: true }, htmlInput: { step: 60 } }}
                  onChange={(event) => setStartTime(event.target.value)}
                />
                <TextField
                  id='schedule-end'
                  required
                  label='Hora de fin'
                  type='time'
                  value={endTime}
                  disabled={busy}
                  slotProps={{ inputLabel: { shrink: true }, htmlInput: { step: 60 } }}
                  onChange={(event) => setEndTime(event.target.value)}
                />
              </>
            ) : (
              <Box
                component='section'
                aria-labelledby='schedule-programming-title'
                sx={{
                  p: { xs: 2, sm: 3 },
                  border: 1,
                  borderColor: 'divider',
                  borderRadius: 2,
                  bgcolor: 'background.paper',
                  '& .MuiOutlinedInput-root:not(.Mui-focused):not(.Mui-error):not(.Mui-disabled):hover .MuiOutlinedInput-notchedOutline':
                    {
                      borderColor: 'primary.main',
                    },
                }}
              >
                <Stack spacing={3}>
                  <Stack direction='row' alignItems='center' spacing={1.5}>
                    <Box
                      sx={(theme) => ({
                        display: 'flex',
                        p: 1,
                        borderRadius: 1.5,
                        color: 'primary.main',
                        bgcolor: alpha(theme.palette.primary.main, 0.08),
                      })}
                    >
                      <CalendarMonthOutlined />
                    </Box>
                    <Box>
                      <Typography id='schedule-programming-title' variant='h6'>
                        1. ¿Cuándo atenderás?
                      </Typography>
                      <Typography variant='body2' color='text.secondary'>
                        Elige la fecha, el turno y las horas de atención.
                      </Typography>
                    </Box>
                  </Stack>
                  <ScheduleDateField
                    label='Fecha inicial'
                    value={date}
                    today={today}
                    disabled={busy}
                    onChange={(nextDate) => {
                      setDate(nextDate);
                      if (endDate && endDate < nextDate) setEndDate('');
                    }}
                  />
                  <Stack spacing={1.5}>
                    <FormLabel id='schedule-shift-label'>Turno de atención</FormLabel>
                    <ToggleButtonGroup
                      exclusive
                      value={shift}
                      aria-labelledby='schedule-shift-label'
                      disabled={busy || !date || pastDate}
                      onChange={(_, next: string | null) => {
                        if (!next || next === shift) return;
                        setShift(next);
                        setStartTime('');
                        setEndTime('');
                        setRequestedPatients(null);
                        setPatientAdjustment('');
                      }}
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                        gap: 1.5,
                        '& .MuiToggleButtonGroup-grouped, & .MuiToggleButtonGroup-grouped:not(:first-of-type)': {
                          m: 0,
                          borderRadius: 2,
                          border: 1,
                          borderColor: 'divider',
                          '&.Mui-selected': { borderColor: 'primary.main' },
                        },
                      }}
                    >
                      {SCHEDULE_SHIFTS.map(({ name, start, end }, index) => (
                        <ToggleButton
                          key={name}
                          value={name}
                          aria-label={name}
                          sx={(theme) => ({
                            justifyContent: 'flex-start',
                            gap: 1.5,
                            px: 2,
                            py: 1.75,
                            textTransform: 'none',
                            '&.Mui-selected': {
                              color: 'primary.main',
                              bgcolor: alpha(theme.palette.primary.main, 0.08),
                            },
                            '&.Mui-selected:hover': { bgcolor: alpha(theme.palette.primary.main, 0.12) },
                            '&.Mui-focusVisible': {
                              outline: '2px solid',
                              outlineColor: 'primary.main',
                              outlineOffset: 2,
                            },
                          })}
                        >
                          {index === 0 ? <WbSunnyOutlined /> : <WbTwilightOutlined />}
                          <Stack alignItems='flex-start' spacing={0.25}>
                            <Typography component='span' fontWeight={600}>
                              {name}
                            </Typography>
                            <Typography component='span' variant='body2' color='text.secondary'>
                              {start} – {end}
                            </Typography>
                          </Stack>
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </Stack>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                      gap: 2,
                    }}
                  >
                    <TextField
                      id='schedule-start'
                      fullWidth
                      required
                      label='Hora de inicio'
                      select
                      value={startTime}
                      disabled={busy || !date || pastDate || !shift}
                      slotProps={{
                        inputLabel: { shrink: true },
                        input: {
                          sx: { borderRadius: 2 },
                          startAdornment: (
                            <InputAdornment position='start'>
                              <AccessTimeOutlined fontSize='small' />
                            </InputAdornment>
                          ),
                        },
                        select: {
                          displayEmpty: true,
                          renderValue: (value) =>
                            value
                              ? String(value)
                              : !shift
                                ? 'Selecciona primero un turno'
                                : 'Selecciona la hora de inicio',
                          MenuProps: timeMenuProps,
                        },
                      }}
                      onChange={(event) => {
                        const start = event.target.value;
                        setStartTime(start);
                        const validEnd = endTime && scheduleTimeOptions(shift, start).includes(endTime) ? endTime : '';
                        if (!validEnd) setEndTime('');
                        reconcilePatients(start, validEnd, durationMinutes);
                      }}
                    >
                      {scheduleTimeOptions(shift).map((time) => (
                        <MenuItem key={time} value={time}>
                          {time}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      id='schedule-end'
                      fullWidth
                      required
                      label='Hora de fin'
                      select
                      value={endTime}
                      disabled={busy || !date || pastDate || !startTime}
                      error={Boolean(timeError)}
                      helperText={
                        timeError || (!startTime ? 'Elige el inicio para habilitar la hora final.' : undefined)
                      }
                      slotProps={{
                        inputLabel: { shrink: true },
                        input: {
                          sx: { borderRadius: 2 },
                          startAdornment: (
                            <InputAdornment position='start'>
                              <AccessTimeOutlined fontSize='small' />
                            </InputAdornment>
                          ),
                        },
                        select: {
                          displayEmpty: true,
                          renderValue: (value) =>
                            value
                              ? String(value)
                              : !startTime
                                ? 'Elige primero la hora de inicio'
                                : 'Selecciona la hora de fin',
                          MenuProps: timeMenuProps,
                        },
                      }}
                      onChange={(event) => {
                        setEndTime(event.target.value);
                        reconcilePatients(startTime, event.target.value, durationMinutes);
                      }}
                    >
                      {scheduleTimeOptions(shift, startTime).map((time) => (
                        <MenuItem key={time} value={time}>
                          {time}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Box>
                  <Typography variant='body2' color='text.secondary'>
                    {SCHEDULE_HOURS_HELP}
                  </Typography>
                  <WorkdayConfiguration
                    date={date}
                    shift={shift}
                    startTime={startTime}
                    endTime={endTime}
                    durationMinutes={durationMinutes}
                    patients={patients}
                    plan={preview}
                    capacity={capacity}
                    disabled={busy || !validRange}
                    adjustment={patientAdjustment}
                    onDurationChange={(duration) => {
                      setCustomDuration(false);
                      setDurationMinutes(duration);
                      reconcilePatients(startTime, endTime, duration);
                    }}
                    customDuration={customDuration}
                    onCustomDurationChange={(duration) => {
                      setCustomDuration(true);
                      setDurationMinutes(duration);
                      reconcilePatients(startTime, endTime, duration);
                    }}
                    recurrenceValid={!repeatError}
                    recurrenceControls={
                      <ScheduleRecurrenceFields
                        type={recurrenceType}
                        days={daysOfWeek}
                        endMode={endMode}
                        endDate={endDate}
                        startDate={date}
                        disabled={busy || !preview || Boolean(preview.error)}
                        error={repeatError}
                        onType={setRecurrenceType}
                        onDays={setDaysOfWeek}
                        onEndMode={setEndMode}
                        onEndDate={setEndDate}
                      />
                    }
                    occurrencePreview={
                      <OccurrencePreview
                        dates={nextDates}
                        type={recurrenceType}
                        days={daysOfWeek}
                        startDate={date}
                        endDate={recurrence.endDate}
                      />
                    }
                    onPatientsChange={(count) => {
                      setRequestedPatients(count);
                      setPatientAdjustment('');
                    }}
                  />
                </Stack>
              </Box>
            )}
            {schedule && (
              <FormControlLabel
                label='Horario activo'
                control={
                  <Checkbox checked={isActive} disabled={busy} onChange={(_, checked) => setIsActive(checked)} />
                }
              />
            )}
            {error && <Alert severity='error'>{error}</Alert>}
            <Button
              type='submit'
              startIcon={
                busy ? <CircularProgress size={18} color='inherit' aria-label='Registrando jornada' /> : undefined
              }
              variant='contained'
              disabled={
                busy ||
                loading ||
                !idSpecialty ||
                !specialties ||
                (!schedule && (!preview || Boolean(preview.error) || patients < 1 || Boolean(repeatError)))
              }
            >
              {busy ? 'Guardando…' : schedule ? 'Guardar cambios' : 'Registrar jornada'}
            </Button>
            {schedule && onCancel && (
              <Button disabled={busy} onClick={onCancel}>
                Cancelar edición
              </Button>
            )}
          </Stack>
        </Box>
        <Snackbar
          open={Boolean(success)}
          autoHideDuration={6000}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
          onClose={(_, reason) => {
            if (reason !== 'clickaway') setSuccess('');
          }}
        >
          <Alert
            severity='success'
            variant='filled'
            role='status'
            onClose={() => setSuccess('')}
            sx={{ width: '100%' }}
          >
            {success}
          </Alert>
        </Snackbar>
      </CardContent>
    </Card>
  );
}
