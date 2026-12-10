import { BadRequestException } from '@nestjs/common';
import { Between, DataSource, EntityManager, In } from 'typeorm';
import { Doctor } from 'src/entities/doctors/doctors.entity';
import { Schedule } from 'src/entities/schedules/schedule.entity';
import { ScheduleRule } from 'src/entities/schedules/schedule-rule.entity';
import { occurrenceDates, periodsOverlap } from '@common/utils/schedule-recurrence';
import type { RecurrencePeriod } from '@common/utils/schedule-recurrence';
import { boliviaScheduleToday, workdayPlan } from '@common/utils/schedule-registration';

export const ACTIVE_RULE_SQL =
  '(schedule.id_schedule_rule IS NULL OR EXISTS (SELECT 1 FROM schedule_rules source_rule WHERE source_rule.id_schedule_rule = schedule.id_schedule_rule AND source_rule.is_active = true AND source_rule.deleted_at IS NULL))';
export const ACTIVE_OR_OCCUPIED_SQL = `(${ACTIVE_RULE_SQL} OR EXISTS (SELECT 1 FROM appointments reserved WHERE reserved.id_schedule = schedule.id_schedule AND reserved.status <> 'CANCELLED'))`;
export const timeOverlapSql = (alias: 'schedule' | 'rule') =>
  `${alias}.startTime < :end AND ${alias}.endTime > :start`;

// Keeps recurrence inside the existing schedules domain; no separate availability API.
export class ScheduleRecurrenceService {
  constructor(private readonly source: DataSource) {}

  async assertRules(
    manager: EntityManager,
    idDoctor: number,
    period: RecurrencePeriod,
    start: string,
    end: string,
  ) {
    const candidates = await manager
      .getRepository(ScheduleRule)
      .createQueryBuilder('rule')
      .where('rule.id_doctor = :idDoctor', { idDoctor })
      .andWhere('rule.isActive = true')
      .andWhere(timeOverlapSql('rule'), { start, end })
      .andWhere('(rule.endDate IS NULL OR rule.endDate >= :from)', { from: period.date })
      .andWhere('rule.startDate <= :to', {
        to: period.recurrenceType === 'WEEKLY' ? period.endDate || '9999-12-31' : period.date,
      })
      .getMany();
    if (
      candidates.some((rule) =>
        periodsOverlap(period, {
          date: rule.startDate,
          endDate: rule.endDate,
          recurrenceType: 'WEEKLY',
          daysOfWeek: rule.daysOfWeek,
        }),
      )
    )
      throw new BadRequestException(
        'La jornada se solapa con una regla recurrente activa del médico.',
      );
  }

  async assertConcrete(
    manager: EntityManager,
    idDoctor: number,
    period: RecurrencePeriod,
    start: string,
    end: string,
  ) {
    const qb = manager
      .getRepository(Schedule)
      .createQueryBuilder('schedule')
      .where('schedule.id_doctor = :idDoctor', { idDoctor })
      .andWhere('schedule.isActive = true')
      .andWhere('schedule.date >= :from AND schedule.date <= :to', {
        from: period.date,
        to: period.endDate || '9999-12-31',
      })
      .andWhere('EXTRACT(DOW FROM schedule.date) IN (:...days)', { days: period.daysOfWeek })
      .andWhere(timeOverlapSql('schedule'), { start, end })
      .andWhere(ACTIVE_OR_OCCUPIED_SQL);
    if (await qb.getExists())
      throw new BadRequestException('La jornada se solapa con horarios existentes del médico.');
  }

  async materialize(idDoctor: number, from: string, to: string) {
    const span = (Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000;
    if (!Number.isFinite(span) || span < 0 || span > 30)
      throw new BadRequestException('Consulta un rango de hasta 31 días.');
    const today = boliviaScheduleToday();
    if (to < today) return;
    const lower = from < today ? today : from;
    await this.source.transaction(async (manager) => {
      const doctor = await manager
        .getRepository(Doctor)
        .findOne({ where: { idDoctor, isActive: true }, lock: { mode: 'pessimistic_write' } });
      if (!doctor) return;
      const rules = await manager
        .getRepository(ScheduleRule)
        .createQueryBuilder('rule')
        .innerJoinAndSelect('rule.doctor', 'doctor', 'doctor.isActive = true')
        .innerJoin('doctor.user', 'user', 'user.isActive = true')
        .innerJoin('user.roles', 'role', "role.name = 'DOCTOR' AND role.isActive = true")
        .innerJoinAndSelect('rule.specialty', 'specialty', 'specialty.isActive = true')
        .innerJoin(
          'doctor.specialties',
          'assignment',
          'assignment.idSpecialty = specialty.idSpecialty',
        )
        .where('doctor.idDoctor = :idDoctor', { idDoctor })
        .andWhere('rule.isActive = true')
        .andWhere('rule.startDate <= :to', { to })
        .andWhere('(rule.endDate IS NULL OR rule.endDate >= :from)', { from: lower })
        .getMany();
      if (!rules.length) return;
      const repository = manager.getRepository(Schedule);
      const existing = await repository.find({
        withDeleted: true,
        where: {
          idScheduleRule: In(rules.map((rule) => rule.idScheduleRule)),
          date: Between(lower, to),
        },
        select: { idScheduleRule: true, date: true, startTime: true },
      });
      const keys = new Set(
        existing.map(
          (block) => `${block.idScheduleRule}/${block.date}/${block.startTime.slice(0, 5)}`,
        ),
      );
      const blocks: Schedule[] = [];
      for (const rule of rules) {
        const plan = workdayPlan(
          rule.startTime.slice(0, 5),
          rule.endTime.slice(0, 5),
          rule.durationMinutes,
          rule.requestedPatients,
        );
        if (plan.error) throw new BadRequestException(plan.error);
        for (const date of occurrenceDates(
          {
            date: rule.startDate,
            endDate: rule.endDate,
            daysOfWeek: rule.daysOfWeek,
            recurrenceType: 'WEEKLY',
          },
          lower,
          to,
          31,
        )) {
          for (const slot of plan.slots) {
            const key = `${rule.idScheduleRule}/${date}/${slot.startTime}`;
            if (!keys.has(key)) {
              keys.add(key);
              blocks.push(
                repository.create({
                  ...slot,
                  date,
                  doctor: rule.doctor,
                  specialty: rule.specialty,
                  idScheduleRule: rule.idScheduleRule,
                  createdBy: rule.createdBy,
                }),
              );
            }
          }
        }
      }
      if (blocks.length) await repository.save(blocks);
    });
  }
}
