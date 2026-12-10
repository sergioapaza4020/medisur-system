'use client';

import { useEffect, useRef, useState } from 'react';

import { Alert, Button, Card, CardContent, CircularProgress, Stack, Typography } from '@mui/material';

import { useAuth } from '@/components/auth/AuthGuard';
import ListPagination from '@/components/pagination/ListPagination';
import { doctorsService } from '@/services/doctors/doctorsService';
import type {
  DoctorSelection,
  DoctorSelectionPage,
  SpecialtySelection,
  OperationalSpecialtySelectionPage,
} from '@/types/doctors';
import type { PaginationQuery } from '@/types/pagination';
import { getApiErrorMessage } from '@/utils/http/getApiErrorMessage';
import tableStyles from '@core/styles/table.module.css';

export default function DoctorsBySpecialty({
  onSelectDoctor,
}: {
  onSelectDoctor?: (doctor: DoctorSelection | null, specialty: SpecialtySelection) => void;
}) {
  const { hasPermission } = useAuth();
  const selectionCallback = useRef(onSelectDoctor);
  const allowed = hasPermission('doctor.get-by-specialty');
  const [specialtyQuery, setSpecialtyQuery] = useState<PaginationQuery>({ page: 1, limit: 10 });
  const [specialties, setSpecialties] = useState<OperationalSpecialtySelectionPage | null>(null);
  const [specialtiesCompleted, setSpecialtiesCompleted] = useState<{ query: PaginationQuery; refresh: number } | null>(
    null,
  );
  const [specialtiesRefresh, setSpecialtiesRefresh] = useState(0);
  const [specialtiesError, setSpecialtiesError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SpecialtySelection | null>(null);
  const selectedRef = useRef(selected);
  const [query, setQuery] = useState<PaginationQuery>({ page: 1, limit: 10 });
  const [doctors, setDoctors] = useState<DoctorSelectionPage | null>(null);
  const [completed, setCompleted] = useState<{
    query: PaginationQuery;
    specialty: SpecialtySelection;
    refresh: number;
  } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const specialtiesLoading =
    specialtiesCompleted?.query !== specialtyQuery || specialtiesCompleted?.refresh !== specialtiesRefresh;
  const loading = completed?.query !== query || completed?.specialty !== selected || completed?.refresh !== refresh;
  const selectionInvalid = Boolean(
    specialtiesError ||
    specialties?.data.some((item) => item.idSpecialty === selected?.idSpecialty && !item.hasActiveDoctors),
  );

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    const clearSelection = () => {
      const previous = selectedRef.current;
      if (!previous) return;
      setSelected(null);
      setDoctors(null);
      setCompleted(null);
      setError(null);
      selectionCallback.current?.(null, previous);
    };
    doctorsService
      .selectionSpecialties(specialtyQuery)
      .then((result) => {
        if (!active) return;
        setSpecialtiesError(null);
        const current = result.data.find((item) => item.idSpecialty === selectedRef.current?.idSpecialty);
        if (current && !current.hasActiveDoctors) clearSelection();
        if (specialtyQuery.page > Math.max(1, result.meta.totalPages))
          setSpecialtyQuery({ ...specialtyQuery, page: Math.max(1, result.meta.totalPages) });
        else setSpecialties(result);
      })
      .catch((failure: unknown) => {
        if (active) {
          setSpecialties(null);
          setSpecialtiesError(getApiErrorMessage(failure));
          clearSelection();
        }
      })
      .finally(() => {
        if (active) setSpecialtiesCompleted({ query: specialtyQuery, refresh: specialtiesRefresh });
      });
    return () => {
      active = false;
    };
  }, [allowed, specialtyQuery, specialtiesRefresh]);

  useEffect(() => {
    if (!allowed || !selected || selectionInvalid) return;
    let active = true;
    doctorsService
      .bySpecialty(selected.idSpecialty, query)
      .then((result) => {
        if (!active) return;
        setError(null);
        if (result.meta.total === 0) {
          setSelected(null);
          setDoctors(null);
          setSpecialties((current) =>
            current
              ? {
                  ...current,
                  data: current.data.map((item) =>
                    item.idSpecialty === selected.idSpecialty ? { ...item, hasActiveDoctors: false } : item,
                  ),
                }
              : null,
          );
          selectionCallback.current?.(null, selected);
          return;
        }
        if (query.page > Math.max(1, result.meta.totalPages))
          setQuery({ ...query, page: Math.max(1, result.meta.totalPages) });
        else setDoctors(result);
      })
      .catch((failure: unknown) => {
        if (active) {
          setDoctors(null);
          setError(getApiErrorMessage(failure));
        }
      })
      .finally(() => {
        if (active) setCompleted({ query, specialty: selected, refresh });
      });
    return () => {
      active = false;
    };
  }, [allowed, selected, query, refresh, selectionInvalid]);

  useEffect(() => {
    selectedRef.current = selected;
    selectionCallback.current = onSelectDoctor;
  }, [selected, onSelectDoctor]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reload = () => {
      setSpecialtiesRefresh((value) => value + 1);
      setRefresh((value) => value + 1);
    };
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, []);

  if (!allowed) return <Alert severity='warning'>No tienes permiso para consultar médicos por especialidad.</Alert>;
  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Typography variant='h5'>Médicos por especialidad</Typography>
          <Typography>
            {onSelectDoctor
              ? 'Selecciona una especialidad y un médico para consultar su disponibilidad.'
              : 'Selecciona una especialidad para consultar sus profesionales activos. La consulta no indica horarios ni turnos disponibles.'}
          </Typography>
          <Typography variant='h6'>Especialidades activas</Typography>
          {specialtiesLoading ? (
            <CircularProgress aria-label='Cargando especialidades' />
          ) : specialtiesError ? (
            <Alert
              severity='error'
              action={
                <Button onClick={() => setSpecialtiesRefresh((value) => value + 1)}>Reintentar especialidades</Button>
              }
            >
              {specialtiesError}
            </Alert>
          ) : (
            specialties && (
              <>
                <Stack direction='row' spacing={1} useFlexGap flexWrap='wrap'>
                  {specialties.data.map((specialty) => (
                    <Button
                      key={specialty.idSpecialty}
                      disabled={!specialty.hasActiveDoctors}
                      variant={selected?.idSpecialty === specialty.idSpecialty ? 'contained' : 'outlined'}
                      onClick={() => {
                        if (!hasPermission('doctor.get-by-specialty') || !specialty.hasActiveDoctors) return;
                        onSelectDoctor?.(null, specialty);
                        setSelected(specialty);
                        setQuery((current) => ({ ...current, page: 1 }));
                        setError(null);
                      }}
                    >
                      {specialty.hasActiveDoctors ? specialty.name : `${specialty.name} — Sin médicos disponibles`}
                    </Button>
                  ))}
                </Stack>
                {specialties.data.length > 0 && !specialties.data.some((item) => item.hasActiveDoctors) && (
                  <Typography>No hay especialidades con médicos disponibles en este momento.</Typography>
                )}
                {specialties.data.length === 0 && <Typography>No hay especialidades activas disponibles.</Typography>}
                <ListPagination
                  query={specialtyQuery}
                  meta={specialties.meta}
                  onChange={setSpecialtyQuery}
                  labelRowsPerPage='Especialidades por página'
                />
              </>
            )
          )}
          {!selected || selectionInvalid ? (
            <Typography>Selecciona una especialidad.</Typography>
          ) : (
            <>
              <Typography variant='h6'>Médicos de {selected.name}</Typography>
              {loading ? (
                <CircularProgress aria-label='Cargando médicos' />
              ) : error ? (
                <Alert
                  severity='error'
                  action={<Button onClick={() => setRefresh((value) => value + 1)}>Reintentar médicos</Button>}
                >
                  {error}
                </Alert>
              ) : (
                doctors && (
                  <>
                    <div className='overflow-x-auto'>
                      <table className={tableStyles.table}>
                        <thead>
                          <tr>
                            <th>Profesional</th>
                            {onSelectDoctor && <th>Disponibilidad</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {doctors.data.map((doctor) => (
                            <tr key={doctor.idDoctor}>
                              <td>
                                {doctor.name} {doctor.lastname}
                              </td>
                              {onSelectDoctor && (
                                <td>
                                  <Button
                                    onClick={() => {
                                      if (hasPermission('doctor.get-by-specialty')) onSelectDoctor(doctor, selected);
                                    }}
                                  >
                                    {`Seleccionar ${doctor.name} ${doctor.lastname}`}
                                  </Button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {doctors.data.length === 0 && (
                      <Typography>No hay médicos activos asociados a esta especialidad.</Typography>
                    )}
                    <ListPagination
                      query={query}
                      meta={doctors.meta}
                      onChange={setQuery}
                      labelRowsPerPage='Médicos por página'
                    />
                  </>
                )
              )}
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
