import { DataSource, EntityManager } from 'typeorm';
import { Doctor } from 'src/entities/doctors/doctors.entity';
import { Specialty } from 'src/entities/specialties/specialties.entity';
import { ScheduleRule } from 'src/entities/schedules/schedule-rule.entity';
import { SchedulesService } from './schedules.service';

describe('Recurring workday registration and deactivation', () => {
  const qb = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getMany: jest.fn(),
    getExists: jest.fn(),
  };
  const doctors = { findOne: jest.fn() };
  const specialties = { findOne: jest.fn() };
  const rules = {
    createQueryBuilder: jest.fn(() => qb),
    save: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const schedules = {
    createQueryBuilder: jest.fn(() => qb),
    save: jest.fn(),
    create: jest.fn((value: unknown) => value),
  };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === Doctor
        ? doctors
        : entity === Specialty
          ? specialties
          : entity === ScheduleRule
            ? rules
            : schedules,
  } as unknown as EntityManager;
  const transaction = jest.fn((callback: (m: EntityManager) => Promise<unknown>) =>
    callback(manager),
  );
  const service = new SchedulesService({ transaction } as unknown as DataSource);
  const dto = {
    date: '2026-11-02',
    idSpecialty: 2,
    startTime: '08:00',
    endTime: '12:30',
    durationMinutes: 25,
    requestedPatients: 3,
    recurrenceType: 'WEEKLY' as const,
    daysOfWeek: [1, 3, 5],
    endDate: null,
  };
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-11-02T22:00:00Z'));
    doctors.findOne.mockResolvedValue({ idDoctor: 3 });
    specialties.findOne.mockResolvedValue({ idSpecialty: 2 });
    qb.getMany.mockResolvedValue([]);
    qb.getExists.mockResolvedValue(false);
    rules.save.mockResolvedValue({ idScheduleRule: 4 });
    rules.findOne.mockResolvedValue({ idScheduleRule: 4 });
    rules.update.mockResolvedValue({ affected: 1 });
  });
  afterEach(() => jest.useRealTimers());
  it('saves one open rule, not occurrence rows, and recalculates capacity and a bounded preview', async () => {
    const result = await service.create(dto, 7);
    expect(result).toMatchObject({
      idScheduleRule: 4,
      maxCapacity: 10,
      requestedPatients: 3,
      unusedMinutes: 195,
      schedules: [],
    });
    expect(rules.save).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: '2026-11-02',
        endDate: null,
        daysOfWeek: [1, 3, 5],
        durationMinutes: 25,
        doctor: { idDoctor: 3 },
        createdBy: 7,
      }),
    );
    expect(schedules.save).not.toHaveBeenCalled();
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(result).toHaveProperty(
      'nextOccurrences',
      expect.arrayContaining(['2026-11-02', '2026-11-04']),
    );
  });
  it('supports a finite rule and quarter-hour bounds with non-grid consultation duration', async () => {
    await expect(
      service.create(
        {
          ...dto,
          startTime: '10:45',
          endTime: '12:30',
          durationMinutes: 35,
          endDate: '2026-11-30',
        },
        7,
      ),
    ).resolves.toMatchObject({ maxCapacity: 3, unusedMinutes: 0 });
    expect(rules.save).toHaveBeenCalledWith(
      expect.objectContaining({ endDate: '2026-11-30', durationMinutes: 35 }),
    );
  });
  it.each([
    { daysOfWeek: [] },
    { daysOfWeek: [7] },
    { daysOfWeek: [1, 1] },
    { endDate: '2026-11-01' },
    { durationMinutes: 181 },
    { requestedPatients: 999 },
    { startTime: '08:10' },
    { date: '2026-11-01' },
  ])('rejects invalid recurrence before writing %j', async (invalid) => {
    await expect(service.create({ ...dto, ...invalid }, 7)).rejects.toThrow();
    expect(rules.save).not.toHaveBeenCalled();
    expect(schedules.save).not.toHaveBeenCalled();
  });
  it('rejects overlapping rules before creating a new rule', async () => {
    qb.getMany.mockResolvedValue([{ startDate: '2026-11-02', endDate: null, daysOfWeek: [1] }]);
    await expect(service.create(dto, 7)).rejects.toThrow('solapa');
    expect(rules.save).not.toHaveBeenCalled();
  });
  it.each(['2026-11-02', '2026-11-30', null])(
    'allows deactivation with past start and end %s',
    async (endDate) => {
      rules.findOne.mockResolvedValue({ startDate: '2026-10-01', endDate });
      await expect(service.deactivateRule(4, 7)).resolves.toMatchObject({ isActive: false });
    },
  );
  it('rejects deactivation of a finished rule without writing', async () => {
    rules.findOne.mockResolvedValue({ startDate: '2026-10-01', endDate: '2026-11-01' });
    await expect(service.deactivateRule(4, 7)).rejects.toMatchObject({
      response: { statusCode: 409 },
    });
    expect(rules.update).not.toHaveBeenCalled();
  });
  it('deactivates only an owned rule under the doctor lock without deleting slots or appointments', async () => {
    await expect(service.deactivateRule(4, 7)).resolves.toEqual({
      idScheduleRule: 4,
      isActive: false,
    });
    expect(rules.findOne).toHaveBeenCalledWith({
      where: { idScheduleRule: 4, doctor: { idDoctor: 3 } },
    });
    expect(rules.update).toHaveBeenCalledWith(4, { isActive: false, updatedBy: 7 });
    expect(schedules.save).not.toHaveBeenCalled();
    rules.findOne.mockResolvedValue(null);
    await expect(service.deactivateRule(99, 7)).rejects.toThrow('propia');
  });
});
