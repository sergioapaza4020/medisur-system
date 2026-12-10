# Jornadas y recurrencia médica

## Arquitectura

Cada fila de `schedules` continúa siendo un cupo reservable, con identificador, versión, fecha civil, inicio, fin, médico, especialidad y auditoría. Las citas siguen referenciando ese identificador; no se cambia su modelo ni su lógica.

Una jornada única conserva el registro transaccional de cupos consecutivos. Las jornadas semanales se guardan en `schedule_rules`, con médico, especialidad, fecha inicial, fecha final nullable, días de semana, inicio, fin, duración, pacientes y estado activo. El vínculo opcional `schedules.id_schedule_rule` identifica el origen de los cupos recurrentes.

Aplicar antes de desplegar la migración `1793491200000-ScheduleRecurrence` mediante `pnpm --filter medisur-system-backend migration:run`. Añade tabla, FK e índice único por regla/fecha/inicio; los horarios existentes permanecen sin regla. No se ejecutan migraciones automáticamente ni se modifica la base de la aplicación durante las pruebas.

## Contrato de registro

Se amplía el mismo `POST /schedules`, con sesión y permiso existente `schedule.create`:

```json
{
  "idSpecialty": 2,
  "date": "2026-11-02",
  "startTime": "08:00",
  "endTime": "12:30",
  "durationMinutes": 25,
  "requestedPatients": 3,
  "recurrenceType": "WEEKLY",
  "daysOfWeek": [1, 3, 5],
  "endDate": "2026-11-30"
}
```

- `date` representa la fecha inicial, conservando el nombre y contrato anterior.
- `recurrenceType`: `ONCE` o `WEEKLY`; omitirlo conserva una sola fecha.
- Días: convención JavaScript ya utilizada en los calendarios, domingo 0, lunes 1, hasta sábado 6. Son enteros únicos; una regla semanal exige al menos uno.
- `endDate`: inclusive. `null` o ausencia representa regla abierta; no implica materializar infinitas fechas. La interfaz distingue «Semanal» y su finalización «Hasta una fecha» o «Sin fecha de finalización».
- Duración: entero entre 15 y 180 minutos, sin obligación de ser múltiplo de 15. Los botones rápidos de 15/20/30/45/60 se conservan como alternativa al campo personalizado.
- Inicio y fin de la jornada: intervalos de 15 minutos dentro de 08:00–12:30 o 14:30–19:30. Los cupos derivados pueden terminar en otros minutos, por ejemplo 08:25.
- Duración y cantidad siguen siendo obligatorias juntas. Una regla semanal siempre las exige. El registro simple heredado sin ambas conserva su respuesta anterior.
- El médico siempre se obtiene de la sesión. Capacidad, cupos y fechas calculadas por el cliente no se usan como fuente de verdad.

Capacidad = floor(minutos disponibles / duración). Cantidad entera entre 1 y capacidad. Los cupos empiezan consecutivamente desde el inicio, sin cupos parciales. Tiempo sobrante = minutos disponibles menos cantidad por duración; no se distribuye automáticamente.

La respuesta única conserva los cupos guardados. Una regla devuelve su identificador, capacidad, cantidad, sobrante y como máximo ocho próximas fechas; no devuelve ni guarda todos sus cupos futuros.

## HU-HOR-03 y materialización acotada

`GET /schedules/availability` conserva permiso, parámetros, respuesta y paginación. Internamente:

1. Valida la consulta existente, de una fecha o hasta 31 días inclusivos.
2. Bajo el mismo bloqueo del médico usado por registro y reservas, busca reglas activas elegibles en el rango.
3. Calcula solo las ocurrencias dentro de ese rango, desde hoy en Bolivia.
4. Guarda únicamente cupos todavía inexistentes. El índice único y el bloqueo evitan duplicados; se respetan también claves de cupos inactivos o eliminados lógicamente.
5. Ejecuta la consulta habitual de disponibilidad sobre `schedules`, incluyendo elegibilidad, comienzo futuro y exclusión de citas ocupadas.

Este GET puede persistir el caché acotado de identidades reservables. Es necesario conservar `idSchedule` para no cambiar citas. La regla es la configuración autoritativa, y los cupos generados son inmutables desde la edición individual actual. No hay otra API ni otra fuente de disponibilidad, ni generación de meses/años completos al registrar. Autoría de cupos: médico que creó la regla, no quien consulta disponibilidad.

Fechas y recurrencia usan días civiles `AAAA-MM-DD` en Bolivia. El día de semana y la aritmética se calculan al mediodía UTC sobre esa cadena, sin convertir una fecha local en otra. Hoy continúa permitido aunque la hora haya pasado; HU-HOR-03 conserva su filtro de comienzos futuros.

## Conflictos y desactivación

Se reutiliza la condición de intersección de intervalos, con extremos adyacentes permitidos. La validación considera médico, reglas activas/no eliminadas, días comunes, horarios y vigencias inclusive. Una vigencia abierta se trata como abierta; basta buscar el primer día común en una semana del periodo compartido. Vigencias sin intersección o sin un día efectivo común no chocan.

También se validan horarios concretos. Registrar o editar un bloque único no puede invadir una regla aún no materializada. Reglas nuevas tampoco pueden invadir horarios ya persistidos. El rango completo de una regla delimita su conflicto, aunque el médico habilite menos pacientes.

Endpoints mínimos de gestión, sin interfaz de edición masiva y con el permiso existente `schedule.update`:

- `GET /schedules/rules?page=1&limit=10`: reglas propias paginadas, sin datos personales.
- `PATCH /schedules/rules/:id/deactivate`: desactiva solo una regla propia bajo el bloqueo del médico.

Desactivar no elimina cupos ni citas. La consulta y la validación de reservas dejan de ofrecer cupos de reglas inactivas. Los cupos que conserven citas no canceladas siguen bloqueando nuevas jornadas para evitar invadir reservas existentes. La edición individual rechaza cupos recurrentes, evitando crear excepciones implícitas.

## Interfaz y pruebas

Una página con jornada, duración, pacientes, repetición y vista previa. El campo personalizado deselecciona los botones rápidos, y elegir un botón limpia el personalizado. La cantidad se ajusta cuando disminuye la capacidad. La vista previa presenta cupos de una jornada y hasta ocho próximas ocurrencias por separado; no calcula años de fechas.

Tests cubren duración personalizada, intervalos de 15 minutos, capacidad, sobrante, selección única de duración, reglas finitas/abiertas, días, periodos disjuntos, conflictos, generación acotada sin duplicados, autorización y desactivación. Los fixtures de integración existentes incorporan la nueva entidad para crear el esquema completo, sin cambiar lógica de citas ni clínica.

Las pruebas PostgreSQL usan exclusivamente `APPOINTMENTS_TEST_DATABASE_URL` y un esquema aislado. La prueba de horarios aplica la migración real y comprueba disponibilidad, concurrencia, deactivación sin borrar reservas y rollback. Si falta esa conexión, se omiten como las demás integraciones existentes.

Pendientes futuros deliberados: gestión visual/edición de reglas, versionado de cambios sobre cupos ya materializados y excepciones por fecha (feriados, ausencias o vacaciones). No se implementan feriados automáticos, pausas personalizadas, sincronización externa ni cambios destructivos sobre citas.


## Diagnóstico de esquema pendiente

Si `POST /api/schedules` responde 500 y PostgreSQL informa `42P01: relation "schedule_rules" does not exist` en `ScheduleRecurrenceService.assertRules`, comprobar `pnpm --filter medisur-system-backend migration:show`. La versión de código con recurrencia requiere `ScheduleRecurrence1793491200000` aplicada: ejecutar `pnpm --filter medisur-system-backend migration:run` antes de habilitar el registro. No usar `synchronize: true` ni convertir un error de infraestructura en un error de validación.

El test PostgreSQL reproduce el payload reportado (06/11/2026–10/11/2026, lunes/martes, 08:00–12:30, 30 minutos y 7 pacientes) en un esquema desechable: verifica el 500 sin migración, aplica la migración real, confirma 201 y fechas 09/11 y 10/11; también comprueba 400 para conflictos y entradas inválidas. La conexión de pruebas debe ser directa, sin pool transaccional que rechace `options.search_path`. Las pruebas de inserción en la base configurada se revierten; no se dejan jornadas de diagnóstico.


## Edición e historial

En Mis horarios, los cupos anteriores al día civil de Bolivia siguen visibles y no se pueden editar. El PUT valida la fecha almacenada y devuelve 409 antes de escribir; hoy sigue permitido aunque la hora de atención ya haya pasado.

Las reglas recurrentes solo admiten desactivación en la API actual. La desactivación devuelve 409 cuando su fecha final ya pasó; una fecha inicial pasada no impide desactivar una regla vigente o indefinida. La edición de futuras ocurrencias requiere una funcionalidad aparte que preserve cupos históricos y citas.
