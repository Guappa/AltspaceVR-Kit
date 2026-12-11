import { isNumber } from "../../math/readers.ts";
import { TEXT } from "../../text.ts";

export interface ScheduleEntry {
  preset: string;
  // "HH:MM" to "HH:MM" on the schedule's clock, the start included and the end not, wrapping past midnight
  hours?: readonly [string, string];
  // "MM-DD" to "MM-DD", both days included, wrapping past the new year
  days?: readonly [string, string];
}

// The first entry that holds names the preset; outside every entry, `otherwise`.
export interface EnvironmentSchedule {
  entries: readonly ScheduleEntry[];
  otherwise: string;
  // minutes the schedule's clock runs ahead of UTC; a fixed offset, so summer time takes entries of its own
  utcOffsetMinutes?: number;
}

const MINUTES_IN_DAY = 24 * 60;
const MINUTE_MS = 60_000;
const CLOCK_TIME = /^(\d{2}):(\d{2})$/;
const CALENDAR_DAY = /^(\d{2})-(\d{2})$/;
// a day of the year as one comparable number, months apart by more than any month's days
const MONTH_SPAN = 32;
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function minuteOfDay(text: string): number | null {
  const match = CLOCK_TIME.exec(text);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const total = hours * 60 + minutes;
  return minutes < 60 && total <= MINUTES_IN_DAY ? total : null;
}

function dayOfYear(text: string): number | null {
  const match = CALENDAR_DAY.exec(text);
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]!) return null;
  return month * MONTH_SPAN + day;
}

const within = (value: number, start: number, end: number, endIncluded: boolean): boolean => {
  const beforeEnd = endIncluded ? value <= end : value < end;
  return start <= end ? value >= start && beforeEnd : value >= start || beforeEnd;
};

export function scheduleProblems(schedule: EnvironmentSchedule, presets: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  const known = (preset: string, where: string): void => {
    if (!presets.has(preset)) problems.push(TEXT.environments.unknownName(where, "preset", preset, [...presets]));
  };
  known(schedule.otherwise, "schedule.otherwise");
  if (schedule.utcOffsetMinutes !== undefined && !isNumber(schedule.utcOffsetMinutes))
    problems.push(TEXT.environments.badNumber("schedule", "utcOffsetMinutes", schedule.utcOffsetMinutes));
  schedule.entries.forEach((entry, index) => {
    const where = `schedule.entries[${index}]`;
    known(entry.preset, where);
    if (entry.hours) {
      const [start, end] = entry.hours.map(minuteOfDay);
      if (start === null || end === null || start === undefined || end === undefined)
        problems.push(TEXT.environments.badHours(where, entry.hours));
      else if (start === end) problems.push(TEXT.environments.emptyHours(where, entry.hours));
    }
    if (entry.days?.map(dayOfYear).some((day) => day === null)) problems.push(TEXT.environments.badDays(where, entry.days));
    if (!entry.hours && !entry.days) problems.push(TEXT.environments.openEntry(where));
  });
  return problems;
}

// Which entry holds at `milliseconds` on the shared clock, or -1 for `otherwise`.
export function scheduledEntry(schedule: EnvironmentSchedule, milliseconds: number): number {
  const local = new Date(milliseconds + (schedule.utcOffsetMinutes ?? 0) * MINUTE_MS);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const day = (local.getUTCMonth() + 1) * MONTH_SPAN + local.getUTCDate();
  return schedule.entries.findIndex((entry) => {
    if (entry.hours && !within(minute, minuteOfDay(entry.hours[0])!, minuteOfDay(entry.hours[1])!, false)) return false;
    return !entry.days || within(day, dayOfYear(entry.days[0])!, dayOfYear(entry.days[1])!, true);
  });
}

export const scheduledPreset = (schedule: EnvironmentSchedule, entry: number): string =>
  entry < 0 ? schedule.otherwise : schedule.entries[entry]!.preset;
