import { Test } from '@nestjs/testing';
import { Server } from 'http';
import request from 'supertest';
import { createValidationPipe } from '@core/pipes/validation.pipe';
import { HttpExceptionFilter } from '@core/filters/http-exception/http-exception.filter';
import { SchedulesController } from 'src/controllers/schedules/schedules.controller';
import * as registration from '@common/utils/schedule-registration';
import { ScheduleRule } from 'src/entities/schedules/schedule-rule.entity';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { Schedule } from 'src/entities/schedules/schedule.entity';
import { Doctor } from 'src/entities/doctors/doctors.entity';
import { User } from 'src/entities/users/users.entity';
import { Specialty } from 'src/entities/specialties/specialties.entity';
import { Role } from 'src/entities/roles/roles.entity';
import { Permission } from 'src/entities/permissions/permissions.entity';
import { UserSession } from 'src/entities/user-sessions/user-sessions.entity';
import { Appointment } from 'src/entities/appointments/appointment.entity';
import { AvailabilityQueryDto } from 'src/dtos/schedules/availability-query.dto';
import { SchedulesService } from './schedules.service';
import { addCalendarDays, calendarDay } from '@common/utils/schedule-recurrence';
import { ScheduleRecurrence1793491200000 } from 'src/database/migrations/1793491200000-ScheduleRecurrence';

// Reuses the existing opt-in test database and an isolated disposable schema.
const postgres = process.env.APPOINTMENTS_TEST_DATABASE_URL ? describe : describe.skip;
postgres('Workday persistence and HU-HOR-03 compatibility', () => {
  let source: DataSource;
  let admin: DataSource;
  let service: SchedulesService;
  let doctor: Doctor;
  let user: User;
  let specialty: Specialty;
  const schema = `workday_${randomUUID().replace(/-/g, '')}`;
  const date = '2099-11-02';
  beforeAll(async () => {
    admin = await new DataSource({
      type: 'postgres',
      url: process.env.APPOINTMENTS_TEST_DATABASE_URL,
    }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    source = await new DataSource({
      type: 'postgres',
      url: process.env.APPOINTMENTS_TEST_DATABASE_URL,
      schema,
      extra: { options: `-c search_path=${schema},public` },
      entities: [
        ScheduleRule,
        Schedule,
        Doctor,
        User,
        Specialty,
        Role,
        Permission,
        UserSession,
        Appointment,
      ],
      synchronize: true,
    }).initialize();
    // Exercise the production migration, including FK, capacity and unique slot constraints.
    await source.query('ALTER TABLE schedules DROP COLUMN id_schedule_rule');
    await source.query('DROP TABLE schedule_rules');
    const runner = source.createQueryRunner();
    await new ScheduleRecurrence1793491200000().up(runner);
    await runner.release();
    service = new SchedulesService(source);
  }, 30000);
  beforeEach(async () => {
    await source.query(
      'TRUNCATE appointments, schedules, doctor_specialty, doctors, user_role, users, role_permission, roles, specialties RESTART IDENTITY CASCADE',
    );
    const role = await source.getRepository(Role).save({ name: 'DOCTOR' });
    user = await source.getRepository(User).save({
      name: 'Doctor',
      lastname: 'Test',
      email: 'doctor@example.test',
      password: 'unused',
      ci: '1',
      roles: [role],
    });
    specialty = await source.getRepository(Specialty).save({ name: 'Cardiología' });
    doctor = await source.getRepository(Doctor).save({ user, specialties: [specialty] });
  });
  afterAll(async () => {
    if (source?.isInitialized) await source.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });
  const dto = () => ({
    idSpecialty: specialty.idSpecialty,
    date,
    startTime: '08:00',
    endTime: '12:30',
    durationMinutes: 30,
    requestedPatients: 6,
  });
  const available = () =>
    service.availability(
      Object.assign(new AvailabilityQueryDto(), { idDoctor: doctor.idDoctor, date, limit: 100 }),
    );
  it('regresses the reported POST: missing recurrence migration gives 500; applying it gives 201', async () => {
    const clock = jest.spyOn(registration, 'boliviaScheduleToday').mockReturnValue('2026-11-01');
    const module = await Test.createTestingModule({
      controllers: [SchedulesController],
      providers: [{ provide: SchedulesService, useValue: service }],
    }).compile();
    const app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.use((req: { user?: unknown }, _res: unknown, next: () => void) => {
      req.user = { idUser: user.idUser };
      next();
    });
    app.useGlobalPipes(createValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    const server = app.getHttpServer() as Server;
    const input = {
      date: '2026-11-06',
      daysOfWeek: [1, 2],
      durationMinutes: 30,
      endDate: '2026-11-10',
      endTime: '12:30',
      idSpecialty: specialty.idSpecialty,
      recurrenceType: 'WEEKLY',
      requestedPatients: 7,
      startTime: '08:00',
    };
    const migration = new ScheduleRecurrence1793491200000();
    const runner = source.createQueryRunner();
    try {
      // Only the disposable test schema is rolled back; never the configured application schema.
      await migration.down(runner);
      try {
        await request(server).post('/api/schedules').send(input).expect(500);
        await expect(service.create(input as never, user.idUser)).rejects.toMatchObject({
          driverError: { code: '42P01' },
        });
      } finally {
        await migration.up(runner);
      }
      const response = await request(server).post('/api/schedules').send(input).expect(201);
      expect(response.body).toMatchObject({
        recurrenceType: 'WEEKLY',
        maxCapacity: 9,
        requestedPatients: 7,
        nextOccurrences: ['2026-11-09', '2026-11-10'],
      });
      expect(await source.getRepository(ScheduleRule).count()).toBe(1);
      expect(await source.getRepository(Schedule).count()).toBe(0);
      await request(server).post('/api/schedules').send(input).expect(400);
      for (const invalid of [
        { daysOfWeek: [] },
        { daysOfWeek: null },
        { daysOfWeek: [7] },
        { endDate: '2026-11-05' },
        { endDate: 'not-a-date' },
        { durationMinutes: 0 },
        { durationMinutes: '30' },
        { requestedPatients: 10 },
      ]) {
        await request(server)
          .post('/api/schedules')
          .send({ ...input, ...invalid })
          .expect(400);
      }
      expect(await source.getRepository(ScheduleRule).count()).toBe(1);
    } finally {
      clock.mockRestore();
      await runner.release();
      await app.close();
    }
  }, 60000);

  it('stores an open rule without dates and materializes only bounded availability ranges once', async () => {
    const input = {
      ...dto(),
      recurrenceType: 'WEEKLY' as const,
      daysOfWeek: [calendarDay(date)],
      endDate: null,
      durationMinutes: 25,
    };
    await service.create(input, user.idUser);
    expect(await source.getRepository(Schedule).count()).toBe(0);
    const query = Object.assign(new AvailabilityQueryDto(), {
      idDoctor: doctor.idDoctor,
      from: date,
      to: addCalendarDays(date, 14),
      limit: 100,
    });
    const first = await service.availability(query);
    expect(first.meta.total).toBe(18);
    expect(await source.getRepository(Schedule).count()).toBe(18);
    const second = await service.availability(query);
    expect(second.data.map((slot) => slot.idSchedule)).toEqual(
      first.data.map((slot) => slot.idSchedule),
    );
    expect(await source.getRepository(Schedule).count()).toBe(18);
  });
  it('rejects recurrent/one-off conflicts and permits later validity periods', async () => {
    const weekly = {
      ...dto(),
      recurrenceType: 'WEEKLY' as const,
      daysOfWeek: [calendarDay(date)],
      endDate: addCalendarDays(date, 28),
    };
    await service.create(weekly, user.idUser);
    await expect(
      service.create(
        { ...weekly, startTime: '09:00', endTime: '11:00', requestedPatients: 2 },
        user.idUser,
      ),
    ).rejects.toThrow('solapa');
    await expect(service.create(dto(), user.idUser)).rejects.toThrow('solapa');
    await expect(
      service.create({ ...weekly, date: addCalendarDays(date, 35), endDate: null }, user.idUser),
    ).resolves.toHaveProperty('idScheduleRule');
  });
  it('deactivates recurrence without deleting its persisted slots or occupied appointments', async () => {
    await service.create(
      { ...dto(), recurrenceType: 'WEEKLY', daysOfWeek: [calendarDay(date)], endDate: null },
      user.idUser,
    );
    const rule = await source.getRepository(ScheduleRule).findOneByOrFail({ isActive: true });
    const response = await available();
    const first = await source
      .getRepository(Schedule)
      .findOneByOrFail({ idSchedule: response.data[0].idSchedule });
    const patient = await source.getRepository(User).save({
      name: 'Patient',
      lastname: 'Test',
      email: 'patient@example.test',
      password: 'unused',
      ci: '2',
    });
    await source.getRepository(Appointment).save({
      schedule: first,
      patient,
      doctor,
      specialty,
      date,
      startTime: first.startTime,
      endTime: first.endTime,
    });
    await service.deactivateRule(rule.idScheduleRule, user.idUser);
    expect((await available()).meta.total).toBe(0);
    expect(await source.getRepository(Schedule).count()).toBe(6);
    expect(await source.getRepository(Appointment).count()).toBe(1);
    await expect(service.create(dto(), user.idUser)).rejects.toThrow('solapa');
  });

  it.each([
    { durationMinutes: 30, requestedPatients: 3, lastStart: '09:00', lastEnd: '09:30' },
    { durationMinutes: 30, requestedPatients: 9, lastStart: '12:00', lastEnd: '12:30' },
    { durationMinutes: 25, requestedPatients: 3, lastStart: '08:50', lastEnd: '09:15' },
  ])('persists exactly the requested single-day slots: %j', async (configuration) => {
    const { lastStart, lastEnd, ...input } = configuration;
    const result = await service.create({ ...dto(), ...input }, user.idUser);
    expect(result).toHaveProperty('schedules');
    if (!('schedules' in result)) throw new Error('Expected workday result');
    expect(result.schedules).toHaveLength(input.requestedPatients);
    expect(result.schedules[0].startTime).toBe('08:00');
    expect(result.schedules[input.requestedPatients - 1]).toMatchObject({
      startTime: lastStart,
      endTime: lastEnd,
    });
    expect(await source.getRepository(Schedule).count()).toBe(input.requestedPatients);
  });

  it('publishes each persisted slot through the unchanged availability query', async () => {
    const result = await service.create(dto(), user.idUser);
    expect(result).toMatchObject({ maxCapacity: 9, requestedPatients: 6, unusedMinutes: 90 });
    const response = await available();
    expect(response.meta.total).toBe(6);
    expect(response.data[0]).toMatchObject({ startTime: '08:00:00', endTime: '08:30:00' });
    expect(response.data[5]).toMatchObject({ startTime: '10:30:00', endTime: '11:00:00' });
    const first = await source
      .getRepository(Schedule)
      .findOneByOrFail({ idSchedule: response.data[0].idSchedule });
    const patient = await source.getRepository(User).save({
      name: 'Patient',
      lastname: 'Test',
      email: 'patient@example.test',
      password: 'unused',
      ci: '2',
    });
    await source.getRepository(Appointment).save({
      schedule: first,
      patient,
      doctor,
      specialty,
      date,
      startTime: first.startTime,
      endTime: first.endTime,
    });
    expect((await available()).meta.total).toBe(5);
  });

  it('serializes competing workdays without partial or duplicate registrations', async () => {
    const results = await Promise.allSettled([
      service.create(dto(), user.idUser),
      service.create(dto(), user.idUser),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await source.getRepository(Schedule).count()).toBe(6);
  });

  it('rolls back all slots if insertion fails partway through the workday', async () => {
    await source.query(
      `CREATE FUNCTION fail_workday() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.start_time >= '09:00'::time THEN RAISE EXCEPTION 'test failure'; END IF; RETURN NEW; END $$`,
    );
    await source.query(
      'CREATE TRIGGER fail_workday BEFORE INSERT ON schedules FOR EACH ROW EXECUTE FUNCTION fail_workday()',
    );
    try {
      await expect(service.create(dto(), user.idUser)).rejects.toThrow('test failure');
      expect(await source.getRepository(Schedule).count()).toBe(0);
    } finally {
      await source.query('DROP TRIGGER fail_workday ON schedules');
      await source.query('DROP FUNCTION fail_workday()');
    }
  });
});
