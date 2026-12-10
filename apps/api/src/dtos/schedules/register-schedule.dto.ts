import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { CreateScheduleDto } from './create-schedule.dto';
import type { RecurrenceType } from '@common/utils/schedule-recurrence';

// Both fields are required together. Omitting both preserves the existing single-block API.
export class RegisterScheduleDto extends CreateScheduleDto {
  @ValidateIf(
    (dto: RegisterScheduleDto) =>
      dto.durationMinutes !== undefined ||
      dto.requestedPatients !== undefined ||
      dto.recurrenceType === 'WEEKLY',
  )
  @IsInt()
  @Min(15)
  @Max(180)
  durationMinutes?: number;

  @ValidateIf(
    (dto: RegisterScheduleDto) =>
      dto.durationMinutes !== undefined ||
      dto.requestedPatients !== undefined ||
      dto.recurrenceType === 'WEEKLY',
  )
  @IsInt({ message: 'La cantidad de pacientes debe ser un entero.' })
  @Min(1)
  requestedPatients?: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(['ONCE', 'WEEKLY'])
  recurrenceType?: RecurrenceType;

  @ValidateIf(
    (dto: RegisterScheduleDto) => dto.recurrenceType === 'WEEKLY' || dto.daysOfWeek !== undefined,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOfWeek?: number[];

  @ValidateIf((_, value: unknown) => value !== undefined && value !== null)
  @Matches(/^(?!0000)\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endDate?: string | null;
}
