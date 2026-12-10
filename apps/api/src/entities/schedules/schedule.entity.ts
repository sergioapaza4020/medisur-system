import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  VersionColumn,
  Index,
} from 'typeorm';
import { BaseEntity } from '@common/entities/base.entity';
import { Doctor } from '../doctors/doctors.entity';
import { Specialty } from '../specialties/specialties.entity';

@Entity('schedules')
@Index('UQ_schedule_rule_slot', ['idScheduleRule', 'date', 'startTime'], {
  unique: true,
  where: '"id_schedule_rule" IS NOT NULL',
})
export class Schedule extends BaseEntity {
  @PrimaryGeneratedColumn({ name: 'id_schedule' })
  idSchedule: number;

  @ManyToOne(() => Doctor, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_doctor' })
  doctor: Doctor;

  @ManyToOne(() => Specialty, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'id_specialty' })
  specialty: Specialty;

  @VersionColumn({ type: 'integer' })
  version: number;

  @Column({ name: 'id_schedule_rule', type: 'integer', nullable: true })
  idScheduleRule: number | null;

  @Column({ type: 'date' })
  date: string;

  @Column({ name: 'start_time', type: 'time' })
  startTime: string;

  @Column({ name: 'end_time', type: 'time' })
  endTime: string;
}
