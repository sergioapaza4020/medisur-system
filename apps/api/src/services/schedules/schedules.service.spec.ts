import { ScheduleRecurrenceService } from './schedule-recurrence.service';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Doctor } from 'src/entities/doctors/doctors.entity';
import { Specialty } from 'src/entities/specialties/specialties.entity';
import { SchedulesService } from './schedules.service';

describe('Schedule registration', () => {
  const doctor = { idDoctor: 3 };
  const dto = { idSpecialty: 2, date: '2026-11-02', startTime: '09:00', endTime: '10:00' };
  let service: SchedulesService;
  let doctors: { findOne: jest.Mock };
  let specialties: { findOne: jest.Mock };
  let schedules: { createQueryBuilder: jest.Mock; create: jest.Mock; save: jest.Mock };
  let qb: { where: jest.Mock; andWhere: jest.Mock; getExists: jest.Mock };
  beforeEach(() => {
    jest.spyOn(ScheduleRecurrenceService.prototype, 'assertRules').mockResolvedValue();
    jest.useFakeTimers().setSystemTime(new Date('2026-11-02T22:00:00Z'));
    doctors = { findOne: jest.fn().mockResolvedValue(doctor) };
    specialties = { findOne: jest.fn().mockResolvedValue({ idSpecialty: 2 }) };
    qb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getExists: jest.fn().mockResolvedValue(false),
    };
    schedules = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
      create: jest.fn((value: unknown) => value),
      save: jest.fn((value: object) => ({ ...value, idSchedule: 1, isActive: true })),
    };
    const manager = {
      getRepository: (entity: unknown) =>
        entity === Doctor ? doctors : entity === Specialty ? specialties : schedules,
    };
    service = new SchedulesService({
      transaction: (callback: (m: unknown) => unknown) => callback(manager),
    } as unknown as DataSource);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each(['2026-11-02', '2026-11-03'])('accepts today and future dates: %s', async (date) => {
    await expect(service.create({ ...dto, date }, 7)).resolves.toMatchObject({ date });
  });

  it('rejects yesterday before overlap queries or persistence using the Bolivia date at UTC midnight', async () => {
    jest.setSystemTime(new Date('2026-11-03T02:00:00Z'));
    await expect(service.create({ ...dto, date: '2026-11-01' }, 7)).rejects.toThrow(
      'fechas pasadas',
    );
    expect(qb.getExists).not.toHaveBeenCalled();
    expect(schedules.save).not.toHaveBeenCalled();
    await expect(service.create(dto, 7)).resolves.toMatchObject({ date: '2026-11-02' });
  });

  it.each([
    ['08:00', '09:00'],
    ['08:00', '12:30'],
    ['11:30', '12:30'],
    ['14:30', '15:00'],
    ['14:30', '19:30'],
    ['18:30', '19:30'],
  ])('accepts same-shift boundaries %s–%s even earlier today', async (startTime, endTime) => {
    await expect(service.create({ ...dto, startTime, endTime }, 7)).resolves.toMatchObject({
      startTime,
      endTime,
    });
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
  ])('rejects %s–%s before overlap queries or persistence', async (startTime, endTime, message) => {
    await expect(service.create({ ...dto, startTime, endTime }, 7)).rejects.toThrow(message);
    expect(qb.getExists).not.toHaveBeenCalled();
    expect(schedules.save).not.toHaveBeenCalled();
  });
  it('uses the session identity and stores only the selected doctor and specialty', async () => {
    await expect(service.create(dto, 7)).resolves.toMatchObject({
      idDoctor: 3,
      idSpecialty: 2,
      idSchedule: 1,
    });
    expect(doctors.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          user: expect.objectContaining({ idUser: 7 }) as unknown,
        }) as unknown,
      }),
    );
    expect(doctors.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
    );
  });
  it.each([
    ['10:00', '10:00'],
    ['11:00', '10:00'],
  ])('rejects invalid interval %s - %s', async (startTime, endTime) => {
    await expect(service.create({ ...dto, startTime, endTime }, 7)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(schedules.save).not.toHaveBeenCalled();
  });
  it('rejects overlaps across all specialties', async () => {
    qb.getExists.mockResolvedValue(true);
    await expect(service.create(dto, 7)).rejects.toThrow('solapa');
    expect(qb.andWhere).toHaveBeenCalledWith(
      'schedule.startTime < :end AND schedule.endTime > :start',
      { start: '09:00', end: '10:00' },
    );
    expect(schedules.save).not.toHaveBeenCalled();
  });
  it('rejects missing or inactive own doctor', async () => {
    doctors.findOne.mockResolvedValue(null);
    await expect(service.create(dto, 7)).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('rejects an inactive specialty', async () => {
    specialties.findOne.mockResolvedValue(null);
    await expect(service.create(dto, 7)).rejects.toThrow('especialidad activa');
  });
  it('rejects unassigned specialty', async () => {
    doctors.findOne
      .mockResolvedValueOnce(doctor)
      .mockResolvedValueOnce(doctor)
      .mockResolvedValueOnce(doctor)
      .mockResolvedValueOnce(null);
    await expect(service.create(dto, 7)).rejects.toThrow('especialidad activa');
  });
});
