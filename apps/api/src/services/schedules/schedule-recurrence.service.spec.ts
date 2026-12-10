import { DataSource, EntityManager } from 'typeorm';
import { Doctor } from 'src/entities/doctors/doctors.entity';
import { ScheduleRule } from 'src/entities/schedules/schedule-rule.entity';
import { ScheduleRecurrenceService, ACTIVE_OR_OCCUPIED_SQL } from './schedule-recurrence.service';

describe('Recurring schedule queries and materialization', () => {
  const rule = {
    idScheduleRule: 4,
    startDate: '2026-11-02',
    endDate: null,
    daysOfWeek: [1, 3, 5],
    startTime: '08:00:00',
    endTime: '12:30:00',
    durationMinutes: 25,
    requestedPatients: 3,
    doctor: { idDoctor: 3 },
    specialty: { idSpecialty: 2 },
    createdBy: 7,
  };
  const qb = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    innerJoinAndSelect: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    getMany: jest.fn(),
    getExists: jest.fn(),
  };
  const rules = { createQueryBuilder: jest.fn(() => qb) };
  const schedules = {
    createQueryBuilder: jest.fn(() => qb),
    find: jest.fn(),
    create: jest.fn((value: object) => value),
    save: jest.fn<Promise<object[]>, [object[]]>(),
  };
  const doctors = { findOne: jest.fn() };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === Doctor ? doctors : entity === ScheduleRule ? rules : schedules,
  } as unknown as EntityManager;
  const transaction = jest.fn((callback: (value: EntityManager) => Promise<unknown>) =>
    callback(manager),
  );
  const service = new ScheduleRecurrenceService({ transaction } as unknown as DataSource);
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-11-01T23:00:00Z'));
    qb.getMany.mockResolvedValue([rule]);
    qb.getExists.mockResolvedValue(false);
    doctors.findOne.mockResolvedValue({ idDoctor: 3 });
    schedules.find.mockResolvedValue([]);
    schedules.save.mockImplementation((rows: object[]) => Promise.resolve(rows));
  });
  afterEach(() => jest.useRealTimers());
  it('rejects open-ended conflicts on common weekdays but allows subsequent validity periods', async () => {
    await expect(
      service.assertRules(
        manager,
        3,
        { date: '2026-11-02', recurrenceType: 'WEEKLY', daysOfWeek: [1], endDate: null },
        '09:00',
        '11:00',
      ),
    ).rejects.toThrow('solapa');
    qb.getMany.mockResolvedValue([{ ...rule, endDate: '2026-11-30' }]);
    await expect(
      service.assertRules(
        manager,
        3,
        { date: '2026-12-01', recurrenceType: 'WEEKLY', daysOfWeek: [1], endDate: null },
        '09:00',
        '11:00',
      ),
    ).resolves.toBeUndefined();
    await expect(
      service.assertRules(
        manager,
        3,
        { date: '2026-11-02', recurrenceType: 'WEEKLY', daysOfWeek: [2, 4] },
        '09:00',
        '11:00',
      ),
    ).resolves.toBeUndefined();
    expect(qb.andWhere).toHaveBeenCalledWith('rule.isActive = true');
  });
  it('checks concrete schedules and keeps booked slots blocking after their rule is disabled', async () => {
    qb.getExists.mockResolvedValue(true);
    await expect(
      service.assertConcrete(
        manager,
        3,
        { date: '2026-11-02', endDate: null, recurrenceType: 'WEEKLY', daysOfWeek: [1] },
        '08:00',
        '12:30',
      ),
    ).rejects.toThrow('existentes');
    expect(qb.andWhere).toHaveBeenCalledWith(ACTIVE_OR_OCCUPIED_SQL);
    expect(qb.andWhere).toHaveBeenCalledWith('EXTRACT(DOW FROM schedule.date) IN (:...days)', {
      days: [1],
    });
  });
  it('materializes only the requested dates and consecutive slots with stable source keys', async () => {
    await service.materialize(3, '2026-11-02', '2026-11-06');
    const blocks = schedules.save.mock.calls[0][0] as {
      date: string;
      startTime: string;
      endTime: string;
      idScheduleRule: number;
    }[];
    expect(blocks).toHaveLength(9);
    expect(blocks[0]).toMatchObject({
      date: '2026-11-02',
      startTime: '08:00',
      endTime: '08:25',
      idScheduleRule: 4,
    });
    expect(blocks[2].endTime).toBe('09:15');
    expect([...new Set(blocks.map((block) => block.date))]).toEqual([
      '2026-11-02',
      '2026-11-04',
      '2026-11-06',
    ]);
    schedules.find.mockResolvedValue(blocks);
    schedules.save.mockClear();
    await service.materialize(3, '2026-11-02', '2026-11-06');
    expect(schedules.save).not.toHaveBeenCalled();
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(doctors.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
    );
  });
  it('filters inactive/deleted rules and operational eligibility in the database query', async () => {
    await service.materialize(3, '2026-11-02', '2026-11-02');
    expect(qb.andWhere).toHaveBeenCalledWith('rule.isActive = true');
    expect(qb.innerJoin).toHaveBeenCalledWith(
      'user.roles',
      'role',
      "role.name = 'DOCTOR' AND role.isActive = true",
    );
    expect(qb.innerJoin).toHaveBeenCalledWith(
      'doctor.specialties',
      'assignment',
      'assignment.idSpecialty = specialty.idSpecialty',
    );
    // Soft-deleted slots are retained as keys rather than being regenerated.
    expect(schedules.find).toHaveBeenCalledWith(expect.objectContaining({ withDeleted: true }));
  });
  it('rejects unbounded or inverted query ranges and does not materialize past dates', async () => {
    await expect(service.materialize(3, '2026-11-02', '2099-01-01')).rejects.toThrow('31');
    await expect(service.materialize(3, '2026-11-06', '2026-11-02')).rejects.toThrow('31');
    await service.materialize(3, '2026-10-01', '2026-10-02');
    expect(transaction).not.toHaveBeenCalled();
  });
});
