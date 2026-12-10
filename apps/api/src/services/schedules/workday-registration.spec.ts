import { ScheduleRecurrenceService } from './schedule-recurrence.service';
import { DataSource } from 'typeorm';
import { Doctor } from 'src/entities/doctors/doctors.entity';
import { Specialty } from 'src/entities/specialties/specialties.entity';
import { SchedulesService } from './schedules.service';

describe('Atomic workday registration', () => {
  const dto = {
    idSpecialty: 2,
    date: '2026-11-02',
    startTime: '08:00',
    endTime: '12:30',
    durationMinutes: 30,
    requestedPatients: 6,
  };
  const doctors = { findOne: jest.fn() };
  const specialties = { findOne: jest.fn() };
  const qb = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getExists: jest.fn(),
  };
  const repository = {
    create: jest.fn(),
    save: jest.fn<Promise<object[]>, [object[]]>(),
    createQueryBuilder: jest.fn(() => qb),
  };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === Doctor ? doctors : entity === Specialty ? specialties : repository,
  };
  const transaction = jest.fn((callback: (value: typeof manager) => unknown) => callback(manager));
  const service = new SchedulesService({ transaction } as unknown as DataSource);
  beforeEach(() => {
    jest.spyOn(ScheduleRecurrenceService.prototype, 'assertRules').mockResolvedValue();
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-11-02T22:00:00Z'));
    doctors.findOne.mockResolvedValue({ idDoctor: 3 });
    specialties.findOne.mockResolvedValue({ idSpecialty: 2, name: 'Cardiología' });
    qb.getExists.mockResolvedValue(false);
    repository.create.mockImplementation((value: unknown) => value);
    repository.save.mockImplementation((values: object[]) =>
      Promise.resolve(
        values.map((value, index) => ({
          ...value,
          idSchedule: index + 1,
          version: 1,
          isActive: true,
        })),
      ),
    );
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('calculates and persists every slot under one doctor lock and transaction', async () => {
    const result = await service.create(dto, 7);
    expect(result).toMatchObject({ maxCapacity: 9, requestedPatients: 6, unusedMinutes: 90 });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(repository.save).toHaveBeenCalledTimes(1);
    const blocks = repository.save.mock.calls[0][0];
    expect(blocks).toHaveLength(6);
    expect(blocks[0]).toMatchObject({
      startTime: '08:00',
      endTime: '08:30',
      createdBy: 7,
      doctor: { idDoctor: 3 },
    });
    expect(blocks[5]).toMatchObject({ startTime: '10:30', endTime: '11:00' });
    expect(blocks[0]).not.toHaveProperty('durationMinutes');
    expect(doctors.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
    );
    expect(qb.getExists).toHaveBeenCalledTimes(1);
  });

  it.each([
    { durationMinutes: 3 },
    { durationMinutes: 60, requestedPatients: 5 },
    { requestedPatients: 99, maxCapacity: 999 },
    { requestedPatients: 1.5 },
    { requestedPatients: undefined },
    { durationMinutes: undefined },
    { startTime: '11:00', endTime: '15:00' },
    { date: '2026-11-01' },
  ])('rejects manipulated registration before persistence: %j', async (invalid) => {
    await expect(service.create({ ...dto, ...invalid }, 7)).rejects.toThrow();
    expect(transaction).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('checks existing overlaps before saving any slot, including across specialties', async () => {
    qb.getExists.mockResolvedValue(true);
    await expect(service.create(dto, 7)).rejects.toThrow('solapa');
    expect(repository.save).not.toHaveBeenCalled();
    expect(qb.andWhere).toHaveBeenCalledWith(
      'schedule.startTime < :end AND schedule.endTime > :start',
      { start: '08:00', end: '12:30' },
    );
  });

  it('propagates a persistence failure through the surrounding transaction', async () => {
    repository.save.mockRejectedValueOnce(new Error('write failed'));
    await expect(service.create(dto, 7)).rejects.toThrow('write failed');
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
