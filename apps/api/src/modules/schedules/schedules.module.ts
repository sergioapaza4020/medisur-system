import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleHistory } from 'src/entities/schedules/schedule-history.entity';
import { Schedule } from 'src/entities/schedules/schedule.entity';
import { ScheduleRule } from 'src/entities/schedules/schedule-rule.entity';
import { SchedulesService } from 'src/services/schedules/schedules.service';
import { SchedulesController } from 'src/controllers/schedules/schedules.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Schedule, ScheduleHistory, ScheduleRule])],
  providers: [SchedulesService],
  exports: [SchedulesService],
  controllers: [SchedulesController],
})
export class SchedulesModule {}
