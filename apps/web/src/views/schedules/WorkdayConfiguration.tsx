import type { ReactNode } from 'react';

import {
  Alert,
  Box,
  Chip,
  Divider,
  FormLabel,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  TextField,
  InputAdornment,
} from '@mui/material';
import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
import AccessTimeOutlined from '@mui/icons-material/AccessTimeOutlined';

import type { workdayPlan } from '@/utils/scheduleRegistration';
import { ATTENTION_DURATIONS } from '@/utils/scheduleRegistration';
import { displayDate } from './availabilityDates';

export default function WorkdayConfiguration({
  date,
  shift,
  startTime,
  endTime,
  durationMinutes,
  patients,
  plan,
  capacity,
  disabled,
  adjustment,
  onDurationChange,
  onPatientsChange,
  customDuration = false,
  onCustomDurationChange,
  recurrenceControls,
  occurrencePreview,
  recurrenceValid = true,
}: {
  date: string;
  shift: string;
  startTime: string;
  endTime: string;
  durationMinutes: number | null;
  patients: number;
  plan: ReturnType<typeof workdayPlan> | null;
  capacity: ReturnType<typeof workdayPlan> | null;
  disabled: boolean;
  adjustment: string;
  onDurationChange: (duration: number) => void;
  onPatientsChange: (patients: number) => void;
  customDuration?: boolean;
  onCustomDurationChange?: (duration: number | null) => void;
  recurrenceControls?: ReactNode;
  occurrencePreview?: ReactNode;
  recurrenceValid?: boolean;
}) {
  const maximum = capacity?.maxCapacity ?? 0;
  const ready = !disabled && plan && !plan.error && recurrenceValid;
  return (
    <Stack spacing={3}>
      <Divider />
      <Stack spacing={1.5}>
        <FormLabel id='workday-duration-label'>2. Duración por atención</FormLabel>
        <Typography variant='body2' color='text.secondary'>
          Selecciona un rango horario para elegir la duración aproximada de cada atención.
        </Typography>
        <ToggleButtonGroup
          color='primary'
          exclusive
          value={customDuration ? null : durationMinutes}
          disabled={disabled}
          aria-labelledby='workday-duration-label'
          onChange={(_, value: number | null) => {
            if (value !== null) onDurationChange(value);
          }}
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 1,
            '& .MuiToggleButtonGroup-grouped, & .MuiToggleButtonGroup-grouped:not(:first-of-type)': {
              m: 0,
              border: 1,
              borderColor: 'divider',
              borderRadius: 1.5,
              minHeight: 44,
              flex: '1 1 64px',
            },
          }}
        >
          {ATTENTION_DURATIONS.map((duration) => (
            <ToggleButton key={duration} value={duration} aria-label={`${duration} minutos por atención`}>
              {duration} min
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <TextField
          id='workday-custom-duration'
          label='Otra duración'
          type='number'
          fullWidth
          disabled={disabled}
          value={customDuration ? (durationMinutes ?? '') : ''}
          error={
            customDuration &&
            durationMinutes !== null &&
            (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 180)
          }
          helperText='Entre 15 y 180 minutos enteros. No es necesario un múltiplo de 15.'
          slotProps={{
            htmlInput: { min: 15, max: 180, step: 1 },
            input: { endAdornment: <InputAdornment position='end'>min</InputAdornment> },
          }}
          onChange={(event) => onCustomDurationChange?.(event.target.value === '' ? null : Number(event.target.value))}
        />
      </Stack>
      {capacity && (
        <Alert severity={maximum > 0 ? 'info' : 'warning'}>
          {maximum > 0
            ? `Con este horario puedes atender hasta ${maximum} ${maximum === 1 ? 'paciente' : 'pacientes'}.`
            : capacity.error}
        </Alert>
      )}
      <Stack spacing={1.5}>
        <FormLabel id='workday-patients-label'>3. ¿Cuántos pacientes deseas atender?</FormLabel>
        <Stack direction='row' spacing={2} alignItems='center' role='group' aria-labelledby='workday-patients-label'>
          <IconButton
            aria-label='Disminuir cantidad de pacientes'
            disabled={disabled || patients <= 1 || maximum === 0}
            onClick={() => onPatientsChange(patients - 1)}
            sx={{ border: 1, borderColor: 'divider', borderRadius: 1.5, width: 44, height: 44 }}
          >
            <Remove />
          </IconButton>
          <Typography aria-live='polite' sx={{ flex: 1, textAlign: 'center', fontWeight: 600 }}>
            {patients > 0 ? `${patients} ${patients === 1 ? 'paciente' : 'pacientes'}` : 'Selecciona la duración'}
          </Typography>
          <IconButton
            aria-label='Aumentar cantidad de pacientes'
            disabled={disabled || maximum === 0 || patients >= maximum}
            onClick={() => onPatientsChange(patients + 1)}
            sx={{ border: 1, borderColor: 'divider', borderRadius: 1.5, width: 44, height: 44 }}
          >
            <Add />
          </IconButton>
        </Stack>
        {adjustment && <Alert severity='info'>{adjustment}</Alert>}
      </Stack>
      {recurrenceControls}
      {ready && (
        <Stack spacing={2} aria-live='polite'>
          <Typography variant='h6'>5. Vista previa de cupos</Typography>
          <Box
            component='dl'
            sx={{
              m: 0,
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'auto 1fr' },
              gap: 1,
              color: 'text.primary',
            }}
          >
            {[
              ['Fecha', displayDate(date, { day: 'numeric', month: 'long', year: 'numeric' })],
              ['Turno', shift],
              ['Horario', `${startTime}–${endTime}`],
              ['Duración', `${durationMinutes} min`],
              ['Capacidad máxima', maximum],
              ['Pacientes', patients],
              ['Cupos generados', plan.slots.length],
            ].map(([label, value]) => (
              <Box key={label} sx={{ display: 'contents' }}>
                <Typography component='dt' variant='body2' color='text.secondary'>
                  {label}
                </Typography>
                <Typography component='dd' variant='body2' sx={{ m: 0, fontWeight: 500 }}>
                  {value}
                </Typography>
              </Box>
            ))}
          </Box>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' },
              gap: 1,
            }}
          >
            {plan.slots.map((slot) => (
              <Chip
                key={slot.startTime}
                icon={<AccessTimeOutlined />}
                label={`${slot.startTime} – ${slot.endTime}`}
                variant='outlined'
                color='primary'
                sx={{ minHeight: 40, color: 'text.primary', borderColor: 'divider' }}
              />
            ))}
          </Box>
          <Typography variant='body2'>
            {patients === 1
              ? `Se generará 1 cupo de ${durationMinutes} minutos.`
              : `Se generarán ${patients} cupos de ${durationMinutes} minutos.`}
          </Typography>
          <Typography variant='body2' color='text.secondary'>
            {plan.unusedMinutes > 0
              ? `Quedarán ${plan.unusedMinutes} minutos sin utilizar.`
              : 'Todo el tiempo seleccionado quedará asignado.'}
          </Typography>
          {occurrencePreview}
        </Stack>
      )}
    </Stack>
  );
}
