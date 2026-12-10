import { MigrationInterface, QueryRunner } from 'typeorm';

export class ScheduleRecurrence1793491200000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE schedule_rules (
      id_schedule_rule SERIAL PRIMARY KEY,
      id_doctor integer NOT NULL REFERENCES doctors(id_doctor) ON DELETE RESTRICT,
      id_specialty integer NOT NULL REFERENCES specialties(id_specialty) ON DELETE RESTRICT,
      start_date date NOT NULL, end_date date, days_of_week integer[] NOT NULL,
      start_time time NOT NULL, end_time time NOT NULL,
      duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 15 AND 180),
      requested_patients integer NOT NULL CHECK (requested_patients > 0),
      is_active boolean NOT NULL DEFAULT true,
      created_by integer, updated_by integer, deleted_by integer,
      created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now(), deleted_at timestamp,
      CHECK (end_date IS NULL OR end_date >= start_date),
      CHECK (cardinality(days_of_week) BETWEEN 1 AND 7 AND days_of_week <@ ARRAY[0,1,2,3,4,5,6]),
      CHECK ((start_time >= '08:00' AND end_time <= '12:30' OR start_time >= '14:30' AND end_time <= '19:30') AND start_time < end_time),
      CHECK (requested_patients * duration_minutes <= EXTRACT(EPOCH FROM (end_time - start_time)) / 60)
    )`);
    await runner.query(
      'CREATE INDEX IDX_schedule_rules_doctor_period ON schedule_rules(id_doctor, start_date, end_date)',
    );
    await runner.query(
      'ALTER TABLE schedules ADD COLUMN id_schedule_rule integer REFERENCES schedule_rules(id_schedule_rule) ON DELETE RESTRICT',
    );
    await runner.query(
      'CREATE UNIQUE INDEX "UQ_schedule_rule_slot" ON schedules(id_schedule_rule, date, start_time) WHERE id_schedule_rule IS NOT NULL',
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    // Generated blocks remain intact, including those referenced by appointments.
    await runner.query(
      'UPDATE schedules SET is_active = false WHERE id_schedule_rule IN (SELECT id_schedule_rule FROM schedule_rules WHERE is_active = false OR deleted_at IS NOT NULL)',
    );
    await runner.query('DROP INDEX "UQ_schedule_rule_slot"');
    await runner.query('ALTER TABLE schedules DROP COLUMN id_schedule_rule');
    await runner.query('DROP TABLE schedule_rules');
  }
}
