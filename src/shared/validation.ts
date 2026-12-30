/**
 * Validation and conversion helpers shared across the sync engine.
 */

export const KIMAI_NAME_FORBIDDEN_CHARACTERS = ['<', '>', '"', '='] as const;

export function findForbiddenKimaiNameCharacters(name: string): string[] {
  return KIMAI_NAME_FORBIDDEN_CHARACTERS.filter((character) => name.includes(character));
}

export function describeForbiddenKimaiNameCharacters(name: string, source: string): string | undefined {
  const forbidden = findForbiddenKimaiNameCharacters(name);
  if (forbidden.length === 0) {
    return undefined;
  }
  const chars = forbidden.map((character) => `'${character}'`).join(', ');
  const plural = forbidden.length > 1 ? 'characters' : 'character';
  return `Kimai does not allow the ${plural} ${chars} in ${source}. Rename it in Jira and try again.`;
}

/**
 * Converts a Jira-style duration string (e.g. "1h 30m", "90m", "2h") into
 * whole seconds. Returns `null` when the input cannot be parsed.
 */
export function parseDurationToSeconds(input: string): number | null {
  const trimmed = input.trim().toLowerCase();
  if (trimmed.length === 0) {
    return null;
  }

  // Support plain "HH:MM" as well as "1h 30m" style tokens.
  const hhmm = /^(\d{1,3}):([0-5]?\d)$/.exec(trimmed);
  if (hhmm) {
    const hours = Number(hhmm[1]);
    const minutes = Number(hhmm[2]);
    return hours * 3600 + minutes * 60;
  }

  const tokenPattern = /(\d+(?:\.\d+)?)\s*(h|m|s)/g;
  let match: RegExpExecArray | null;
  let totalSeconds = 0;
  let matched = false;

  while ((match = tokenPattern.exec(trimmed)) !== null) {
    matched = true;
    const value = Number(match[1]);
    const unit = match[2];
    if (unit === 'h') {
      totalSeconds += value * 3600;
    } else if (unit === 'm') {
      totalSeconds += value * 60;
    } else {
      totalSeconds += value;
    }
  }

  return matched ? Math.round(totalSeconds) : null;
}

/**
 * Converts a number of seconds into an "HH:MM" string.
 */
export function formatSecondsAsHHMM(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Validates that a string is a valid ISO-8601 timestamp.
 */
export function isValidIsoDate(value: string): boolean {
  if (!value) {
    return false;
  }
  const date = new Date(value);
  return !Number.isNaN(date.getTime());
}

/**
 * Computes the ISO-8601 end timestamp given a start timestamp and a
 * duration in seconds.
 */
export function addSecondsToIso(startIso: string, seconds: number): string {
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) {
    throw new RangeError(`Invalid ISO date: ${startIso}`);
  }
  return new Date(start.getTime() + seconds * 1000).toISOString();
}

const CLOCK_TIME_PATTERN = /^(\d{1,2}(?=:)|\d{2}):?(\d{2})$/;

/**
 * Converts a typed clock time such as "13:30", "1330", or "9:05" into
 * "HH:MM". Returns `null` when the input is not a time of day.
 */
export function normalizeClockTime(input: string): string | null {
  const match = CLOCK_TIME_PATTERN.exec(input.trim());
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) {
    return null;
  }
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

/**
 * Returns the message for a time field that does not hold a time of day,
 * or `undefined` when `normalizeClockTime` accepts the value.
 */
export function describeClockTimeProblem(value: string, fieldName: string): string | undefined {
  return normalizeClockTime(value) === null ? `Enter the ${fieldName} as 13:30 or 1330.` : undefined;
}

/**
 * Computes the values to save for a manual entry from its typed times. An end
 * before the start falls on the next day. Returns `null` when a time is not a
 * time of day or the period is empty.
 */
export function manualTimePeriod(
  date: string,
  startTime: string,
  endTime: string,
): { startTime: string; endTime: string; duration: string; timezoneOffsetMinutes: number } | null {
  const start = normalizeClockTime(startTime);
  const end = normalizeClockTime(endTime);
  if (!start || !end) {
    return null;
  }
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  const rawTotalMinutes = minutes(end) - minutes(start);
  if (rawTotalMinutes === 0) {
    return null;
  }
  const totalMinutes = rawTotalMinutes < 0 ? rawTotalMinutes + 24 * 60 : rawTotalMinutes;
  // An ISO timestamp without a zone is interpreted in the browser's local timezone.
  // Reading the offset from this selected date (rather than "now") handles DST changes.
  const selectedLocalTime = new Date(`${date}T${start}:00`);
  return {
    startTime: start,
    endTime: end,
    duration: `${formatSecondsAsHHMM(totalMinutes * 60)}:00`,
    timezoneOffsetMinutes: Number.isNaN(selectedLocalTime.getTime())
      ? new Date().getTimezoneOffset()
      : selectedLocalTime.getTimezoneOffset(),
  };
}
