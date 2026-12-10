import { describe, expect, it } from 'vitest';

import { workdayPlan } from './scheduleRegistration';

describe('Workday capacity and consecutive slots', () => {
  it.each([
    ['08:00', '12:30', 25, 10, 10, 20, '12:10'],
    ['08:00', '10:00', 25, 3, 4, 45, '09:15'],
    ['08:00', '12:30', 35, 7, 7, 25, '12:05'],
    ['08:00', '12:30', 180, 1, 1, 90, '11:00'],
    ['08:00', '12:30', 30, 9, 9, 0, '12:30'],
    ['08:00', '12:30', 30, 6, 9, 90, '11:00'],
    ['08:00', '12:30', 60, 4, 4, 30, '12:00'],
    ['11:30', '12:30', 45, 1, 1, 15, '12:15'],
    ['14:30', '19:30', 30, 10, 10, 0, '19:30'],
    ['08:00', '12:30', 15, 18, 18, 0, '12:30'],
    ['08:00', '12:30', 20, 13, 13, 10, '12:20'],
    ['08:00', '12:30', 45, 6, 6, 0, '12:30'],
  ])('plans %s–%s, %i minutes and %i patients', (start, end, duration, patients, maximum, unused, lastEnd) => {
    const plan = workdayPlan(start, end, duration, patients);
    expect(plan.error).toBeNull();
    expect(plan.maxCapacity).toBe(maximum);
    expect(plan.unusedMinutes).toBe(unused);
    expect(plan.slots).toHaveLength(patients);
    expect(plan.slots[0].startTime).toBe(start);
    expect(plan.slots[plan.slots.length - 1].endTime).toBe(lastEnd);
    plan.slots.forEach((slot, index) => {
      expect(slot.endTime <= end).toBe(true);
      if (index) expect(slot.startTime).toBe(plan.slots[index - 1].endTime);
    });
  });
  it.each([1, 3, 14, 181, 347, 30.5, NaN])('rejects unsupported duration %s', (duration) => {
    expect(workdayPlan('08:00', '12:30', duration, 1).error).toContain('duración');
  });
  it.each([0, -1, 1.5, 10, NaN])('rejects invalid patient count %s', (patients) => {
    expect(workdayPlan('08:00', '12:30', 30, patients).slots).toEqual([]);
    expect(workdayPlan('08:00', '12:30', 30, patients).error).toBeTruthy();
  });
  it('rejects 6 patients in an afternoon with 60-minute consultations', () => {
    expect(workdayPlan('14:30', '19:30', 60, 6).error).toContain('entre 1 y 5');
  });
  it('does not create partial slots when no complete consultation fits', () => {
    const plan = workdayPlan('12:00', '12:30', 45);
    expect(plan.maxCapacity).toBe(0);
    expect(plan.error).toContain('No cabe');
    expect(plan.slots).toEqual([]);
  });
  it('preserves the lunch break and rejects reversed ranges', () => {
    expect(workdayPlan('11:00', '15:00', 30, 1).error).toContain('descanso');
    expect(workdayPlan('10:00', '09:00', 30, 1).error).toContain('anterior');
  });
});
