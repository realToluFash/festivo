import type { HoursRow, HoursTyped, StaffHours } from '@soirely/api-client';

import { minuteOf } from './hoursFlow.ts';

export const EVENT = 'Adaeze & Tunde’s wedding';
export const YOU = 'Folake Adeyemi';
const TIME_ZONE = 'Europe/London';
const THURSDAY = '2026-11-05';
const FRIDAY = '2026-11-06';

/** The event is in London in November, where the clock is UTC's. */
const zoned = (wall: string) => `${wall}:00+00:00`;

const NOW = { after: zoned(`${FRIDAY}T09:40`), during: zoned(`${THURSDAY}T19:40`) } as const;
export const SATURDAY_MORNING = zoned('2026-11-07T09:41');

const minutesFrom = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000;

/** What the API works out from a shift's times. */
function counted(row: HoursRow, live: boolean): HoursRow {
  const { clockedInAt: from, clockedOutAt: to, startsAt, endsAt } = row;
  const assumed = !live && from != null && to == null ? Math.max(0, minutesFrom(from, endsAt)) : 0;

  return {
    ...row,
    scheduledMinutes: minutesFrom(startsAt, endsAt),
    workedMinutes: from == null ? 0 : to == null ? assumed : minutesFrom(from, to),
    assumedMinutes: assumed,
    mark: live || to != null ? null : from == null ? 'no_attendance' : 'not_clocked_out',
    live: from == null ? 'not_yet' : to == null ? 'in' : 'out',
    stillOn: live && from != null && to == null,
  };
}

interface Shift {
  staff: string;
  name: string;
  job: string;
  times: readonly [start: string, end: string];
  clocked?: readonly [start: string, end?: string];
  opens?: string;
}

const onThursday = (time: string) => zoned(time.includes('T') ? time : `${THURSDAY}T${time}`);

export function shiftRow(
  { staff, name, job, times, clocked, opens }: Shift,
  live: boolean,
): HoursRow {
  const [start, end] = times.map(onThursday) as [string, string];
  const [from = null, to = null] = (clocked ?? []).map((time) => onThursday(time ?? ''));

  return counted(
    {
      shiftId: `${staff}.${start.slice(0, 10)}`,
      staffId: staff,
      name,
      removed: false,
      job,
      startsAt: start,
      endsAt: end,
      scheduledMinutes: 0,
      clockedInAt: from,
      clockedOutAt: to,
      recordedInAt: from,
      recordedOutAt: to,
      workedMinutes: 0,
      assumedMinutes: 0,
      mark: null,
      live: 'later',
      opensAt: opens == null ? start : onThursday(opens),
      stillOn: false,
      corrections: [],
    },
    live,
  );
}

const CHIDI = {
  staff: 'chidi',
  name: 'Chidi Okeke',
  job: 'Waiter',
  times: ['18:00', '23:00'],
} as const;
const NGOZI = { staff: 'ngozi', name: 'Ngozi Eze', job: 'Bar', times: ['17:00', '23:30'] } as const;
const TARIQ = {
  staff: 'tariq',
  name: 'Tariq Hassan',
  job: 'Kitchen porter',
  times: ['16:00', '21:00'],
  opens: '15:30',
} as const;

export const rowsAfter = (): HoursRow[] => [
  shiftRow({ ...CHIDI, clocked: ['17:52', '23:10'] }, false),
  shiftRow({ ...NGOZI, clocked: ['17:05'] }, false),
  shiftRow(TARIQ, false),
];

/** Chidi came back on the Friday. */
export const rowsOnFridayToo = (): HoursRow[] => [
  ...rowsAfter(),
  shiftRow(
    {
      ...CHIDI,
      times: [`${FRIDAY}T12:00`, `${FRIDAY}T17:00`],
      clocked: [`${FRIDAY}T11:55`, `${FRIDAY}T17:02`],
    },
    false,
  ),
];

/** Chidi was taken off the roster after working. */
export const rowsWithRemoved = (): HoursRow[] =>
  rowsAfter().map((row) => ({ ...row, removed: row.staffId === CHIDI.staff }));

export const rowsDuring = (): HoursRow[] => [
  shiftRow({ ...CHIDI, clocked: ['17:52'] }, true),
  shiftRow({ ...NGOZI, clocked: ['17:05'] }, true),
  shiftRow(TARIQ, true),
];

/** The bar was set up the evening before, by the same person, until after midnight. */
export const rowsOverTwoDays = (): HoursRow[] => [
  shiftRow(
    {
      ...NGOZI,
      times: ['2026-11-04T18:00', '2026-11-05T00:30'],
      clocked: ['2026-11-04T17:56', '2026-11-05T00:41'],
    },
    false,
  ),
  shiftRow({ ...NGOZI, clocked: ['17:05'] }, false),
  shiftRow(
    {
      staff: 'you',
      name: YOU,
      job: 'Floor lead',
      times: ['16:00', '23:45'],
      clocked: ['15:55', '23:52'],
    },
    false,
  ),
];

export function hoursOf(
  rows: HoursRow[],
  {
    live,
    canCorrect = true,
    now = live ? NOW.during : NOW.after,
  }: { live: boolean; canCorrect?: boolean; now?: string },
): StaffHours {
  const sum = (part: (row: HoursRow) => number) => rows.reduce((all, row) => all + part(row), 0);

  return {
    timeZone: TIME_ZONE,
    now,
    live,
    canCorrect,
    rows,
    summary: {
      workedMinutes: sum((row) => row.workedMinutes),
      scheduledMinutes: sum((row) => row.scheduledMinutes),
      assumedMinutes: sum((row) => row.assumedMinutes),
      noAttendance: sum((row) => (row.mark === 'no_attendance' ? 1 : 0)),
      clockedIn: sum((row) => (row.live === 'in' ? 1 : 0)),
      total: rows.length,
    },
  };
}

function withRow(hours: StaffHours, next: HoursRow): StaffHours {
  const rows = hours.rows.map((row) => (row.shiftId === next.shiftId ? next : row));

  return hoursOf(rows, hours);
}

export function corrected(hours: StaffHours, row: HoursRow, typed: HoursTyped): StaffHours {
  const { clockedInAt: from, clockedOutAt: to } = typed;
  const lines = [
    { field: 'in', was: row.recordedInAt, now: from },
    { field: 'out', was: row.recordedOutAt, now: to },
  ] as const;

  return withRow(
    hours,
    counted(
      {
        ...row,
        clockedInAt: zoned(from),
        clockedOutAt: to == null ? null : zoned(to),
        corrections: lines.flatMap(({ field, was, now }) =>
          now === minuteOf(was) ? [] : [{ field, was, by: YOU, at: hours.now }],
        ),
      },
      hours.live,
    ),
  );
}

export function clockedOut(hours: StaffHours, row: HoursRow): StaffHours {
  const at = onThursday('19:38');

  return withRow(hours, counted({ ...row, clockedOutAt: at, recordedOutAt: at }, hours.live));
}
