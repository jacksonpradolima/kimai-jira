import { parseDurationToSeconds, formatSecondsAsHHMM, addSecondsToIso, isValidIsoDate, normalizeClockTime, describeClockTimeProblem, manualTimePeriod } from '../../src/shared/validation';

describe('parseDurationToSeconds', () => {
  it('parses HH:MM format', () => {
    expect(parseDurationToSeconds('01:30')).toBe(5400);
    expect(parseDurationToSeconds('00:05')).toBe(300);
  });

  it('parses "1h 30m" style durations', () => {
    expect(parseDurationToSeconds('1h 30m')).toBe(5400);
    expect(parseDurationToSeconds('90m')).toBe(5400);
    expect(parseDurationToSeconds('2h')).toBe(7200);
  });

  it('returns null for unparseable input', () => {
    expect(parseDurationToSeconds('')).toBeNull();
    expect(parseDurationToSeconds('not a duration')).toBeNull();
  });
});

describe('formatSecondsAsHHMM', () => {
  it('formats whole hours and minutes', () => {
    expect(formatSecondsAsHHMM(5400)).toBe('01:30');
    expect(formatSecondsAsHHMM(0)).toBe('00:00');
    expect(formatSecondsAsHHMM(3600)).toBe('01:00');
  });

  it('clamps negative values to zero', () => {
    expect(formatSecondsAsHHMM(-100)).toBe('00:00');
  });
});

describe('isValidIsoDate', () => {
  it('accepts valid ISO strings', () => {
    expect(isValidIsoDate('2026-08-27T23:40:00Z')).toBe(true);
  });

  it('rejects invalid strings', () => {
    expect(isValidIsoDate('not-a-date')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
  });
});

describe('addSecondsToIso', () => {
  it('adds seconds to an ISO timestamp', () => {
    expect(addSecondsToIso('2026-08-27T10:00:00.000Z', 3600)).toBe('2026-08-27T11:00:00.000Z');
  });

  it('throws for an invalid start date', () => {
    expect(() => addSecondsToIso('invalid', 60)).toThrow(RangeError);
  });
});

describe('normalizeClockTime', () => {
  it.each([
    ['13:30', '13:30'],
    ['1330', '13:30'],
    ['1311', '13:11'],
    ['1410', '14:10'],
    ['9:05', '09:05'],
    ['00:00', '00:00'],
    ['2359', '23:59'],
    [' 13:30 ', '13:30'],
  ])('normalizes %p to %p', (input, expected) => {
    expect(normalizeClockTime(input)).toBe(expected);
  });

  it.each([
    '', '13', '14:75', '2400', '24:00', '1:5', '13:300', '13-30', 'ab:cd', '13:3',
    '905', '133', '130', '13:60', '1360', '01:30 PM', '1:30 PM', '12:00 AM',
  ])('rejects %p', (input) => {
    expect(normalizeClockTime(input)).toBeNull();
  });
});

describe('describeClockTimeProblem', () => {
  it('accepts a typed time', () => {
    expect(describeClockTimeProblem('1330', 'start time')).toBeUndefined();
  });

  it('explains an invalid time', () => {
    expect(describeClockTimeProblem('14:75', 'start time')).toBe('Enter the start time as 13:30 or 1330.');
  });

  it('explains an empty time', () => {
    expect(describeClockTimeProblem('', 'end time')).toBe('Enter the end time as 13:30 or 1330.');
  });

  it('explains an incomplete time', () => {
    expect(describeClockTimeProblem('13', 'end time')).toBe('Enter the end time as 13:30 or 1330.');
  });
});

describe('manualTimePeriod', () => {
  it('normalizes both times and formats the duration', () => {
    expect(manualTimePeriod('2026-08-30', '1330', '1500')).toMatchObject({
      startTime: '13:30',
      endTime: '15:00',
      duration: '01:30:00',
    });
  });

  it('wraps a period that crosses midnight', () => {
    expect(manualTimePeriod('2026-08-30', '2330', '0030')?.duration).toBe('01:00:00');
  });

  // jest.config.js sets the timezone to America/New_York.
  it.each([
    ['winter', '2026-01-15', 300],
    ['summer', '2026-07-15', 240],
  ])('uses the timezone offset of a selected %s date', (_season, date, offset) => {
    expect(manualTimePeriod(date, '1330', '1500')?.timezoneOffsetMinutes).toBe(offset);
  });

  it.each([
    ['an invalid start', '14:75', '15:00'],
    ['an empty end', '1330', ''],
    ['equal times', '1330', '13:30'],
  ])('returns null for %s', (_reason, startTime, endTime) => {
    expect(manualTimePeriod('2026-08-30', startTime, endTime)).toBeNull();
  });
});
