import {
  addCalendarDays,
  calendarDay,
  occurrenceDates,
  periodsOverlap,
  recurrenceError,
} from './schedule-recurrence';

describe('Local weekly recurrence', () => {
  const weekly = {
    date: '2026-11-02',
    recurrenceType: 'WEEKLY' as const,
    daysOfWeek: [1, 3, 5],
    endDate: null,
  };
  it('uses Sunday zero and preserves Bolivia civil weekdays', () => {
    expect(calendarDay('2026-11-01')).toBe(0);
    expect(calendarDay('2026-11-02')).toBe(1);
    expect(addCalendarDays('2026-11-01', 1)).toBe('2026-11-02');
  });
  it('keeps a single date without recurring days', () => {
    expect(occurrenceDates({ date: '2026-11-02' })).toEqual(['2026-11-02']);
  });
  it('previews only eight future occurrences for an open rule', () => {
    expect(occurrenceDates(weekly)).toEqual([
      '2026-11-02',
      '2026-11-04',
      '2026-11-06',
      '2026-11-09',
      '2026-11-11',
      '2026-11-13',
      '2026-11-16',
      '2026-11-18',
    ]);
  });
  it('supports inclusive end dates and bounded query ranges', () => {
    expect(occurrenceDates({ ...weekly, endDate: '2026-11-06' })).toEqual([
      '2026-11-02',
      '2026-11-04',
      '2026-11-06',
    ]);
    expect(occurrenceDates(weekly, '2026-11-05', '2026-11-12', 31)).toEqual([
      '2026-11-06',
      '2026-11-09',
      '2026-11-11',
    ]);
  });
  it.each([
    { ...weekly, daysOfWeek: [] },
    { ...weekly, daysOfWeek: [7] },
    { ...weekly, daysOfWeek: [1, 1] },
    { ...weekly, endDate: '2026-11-01' },
    { ...weekly, endDate: '2026-02-30' },
    { ...weekly, date: '2026-11-03', endDate: '2026-11-03', daysOfWeek: [1] },
  ])('rejects invalid recurrence %j', (period) => expect(recurrenceError(period)).toBeTruthy());
  it('compares actual weekdays within overlapping validity periods', () => {
    expect(periodsOverlap(weekly, { ...weekly, date: '2027-01-01' })).toBe(true);
    expect(
      periodsOverlap({ ...weekly, endDate: '2026-11-30' }, { ...weekly, date: '2026-12-01' }),
    ).toBe(false);
    expect(periodsOverlap(weekly, { ...weekly, daysOfWeek: [2, 4] })).toBe(false);
    expect(
      periodsOverlap(
        { ...weekly, date: '2026-11-07', endDate: '2026-11-08' },
        { ...weekly, date: '2026-11-07', endDate: '2026-11-08' },
      ),
    ).toBe(false);
  });
  it('checks single-date conflicts against recurring patterns', () => {
    expect(periodsOverlap({ date: '2026-11-02' }, weekly)).toBe(true);
    expect(periodsOverlap({ date: '2026-11-03' }, weekly)).toBe(false);
  });
  it('handles leap days, year changes and upper date boundary without unbounded loops', () => {
    expect(addCalendarDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(occurrenceDates({ ...weekly, date: '9999-12-31', daysOfWeek: [5] })).toHaveLength(1);
  });
});
