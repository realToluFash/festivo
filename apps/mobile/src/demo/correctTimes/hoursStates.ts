import type { HoursRow, StaffHours } from '@soirely/api-client';

import { type TimesDraft, typedOf } from '../../kit/staffHours.ts';
import {
  type Answer,
  type Question,
  type Sheet,
  answered,
  latestRead,
  leavingAsks,
  sheetFor,
} from './hoursFlow.ts';
import {
  SATURDAY_MORNING,
  clockedOut,
  corrected,
  hoursOf,
  rowsAfter,
  rowsDuring,
  rowsOnFridayToo,
  rowsOverTwoDays,
  rowsWithRemoved,
} from './hoursSample.ts';

export interface Start {
  seen: 'loading' | 'notLoaded' | 'shown';
  hours: StaffHours;
  sheet: Sheet | null;
  question: Question | null;
  saved: HoursRow | null;
  /** What the server says to each save in turn, by shift; after these it saves. */
  answers: Readonly<Record<string, readonly Answer[]>>;
  /** Clocks out on another phone while their times are being corrected. */
  leaves: readonly string[];
  /** Whether each read gets through, in turn; after these it does. */
  reads: readonly boolean[];
}

const CHIDI = 'chidi.2026-11-05';
const NGOZI = 'ngozi.2026-11-05';
const TARIQ = 'tariq.2026-11-05';
const YOURS = 'you.2026-11-05';

const REST: Omit<Start, 'hours'> = {
  seen: 'shown',
  sheet: null,
  question: null,
  saved: null,
  answers: {},
  leaves: [],
  reads: [],
};

const after = (more: Partial<Start> = {}): Start => ({
  ...REST,
  hours: hoursOf(rowsAfter(), { live: false }),
  answers: { [TARIQ]: ['notSaved'] },
  ...more,
});

const during = (more: Partial<Start> = {}): Start => ({
  ...REST,
  hours: hoursOf(rowsDuring(), { live: true }),
  leaves: [CHIDI],
  reads: [false],
  ...more,
});

const overTwoDays = (more: Partial<Start> = {}): Start => ({
  ...REST,
  hours: hoursOf(rowsOverTwoDays(), { live: false }),
  answers: { [YOURS]: ['ownShift', 'ownShift'] },
  ...more,
});

function rowIn({ hours }: Start, shift: string): HoursRow {
  const row = hours.rows.find(({ shiftId }) => shiftId === shift);
  if (row == null) throw new Error(`${shift} is not on this page`);

  return row;
}

function opened(
  start: Start,
  shift: string,
  typed: Partial<TimesDraft> = {},
  then: (sheet: Sheet) => Sheet = (sheet) => sheet,
): Start {
  const sheet = sheetFor(shift, rowIn(start, shift));

  return { ...start, sheet: then({ ...sheet, draft: { ...sheet.draft, ...typed } }) };
}

const refused = (sheet: Sheet): Sheet => ({ ...sheet, tried: true });
const asking = (start: Start): Start => ({
  ...start,
  question: start.sheet && leavingAsks(start.sheet),
});
const ENDED = { outTime: '23:10' };
const LATER = { inTime: '18:00' };
const unconfirmed = () => opened(after(), NGOZI, ENDED, (sheet) => answered(sheet, 'unconfirmed'));
const overtaken = (latest: 'unread' | 'notRead', reads: readonly boolean[]) =>
  opened(during({ reads }), CHIDI, LATER, (sheet) => ({
    ...answered(sheet, 'clockedOut'),
    latest,
  }));

function saved(): Start {
  const start = after();
  const row = rowIn(start, NGOZI);
  const typed = typedOf({ ...sheetFor(NGOZI, row).draft, ...ENDED });

  return { ...start, hours: corrected(start.hours, row, typed), saved: row };
}

function reviewed(): Start {
  const start = opened(during({ reads: [] }), CHIDI, LATER);
  const hours = clockedOut(start.hours, rowIn(start, CHIDI));
  const now = { ...start, hours };

  return { ...now, sheet: start.sheet && latestRead(start.sheet, rowIn(now, CHIDI)) };
}

export const STARTS = {
  page: after,
  correct: () => opened(after(), NGOZI, ENDED),
  refused: () => opened(after(), NGOZI, { outTime: '' }, refused),
  leaving: () => asking(opened(after(), NGOZI, ENDED)),
  'not-saved': () => opened(after(), NGOZI, ENDED, (sheet) => answered(sheet, 'notSaved')),
  saved,
  'view-only': () => after({ hours: hoursOf(rowsAfter(), { live: false, canCorrect: false }) }),
  removed: () => after({ hours: hoursOf(rowsWithRemoved(), { live: false }) }),
  'on-shift': during,
  'on-shift-correct': () => opened(during(), CHIDI, LATER),
  loading: () => after({ seen: 'loading' }),
  empty: () => after({ hours: hoursOf([], { live: false }) }),
  'not-loaded': () => after({ seen: 'notLoaded', reads: [false] }),
  unconfirmed,
  'leaving-unconfirmed': () => asking(unconfirmed()),
  'clocked-out': () => overtaken('unread', [false]),
  'latest-not-loaded': () => overtaken('notRead', []),
  'latest-loaded': reviewed,
  'no-start': () => opened(after(), TARIQ, { inTime: '' }, refused),
  'end-before-start': () => opened(after(), NGOZI, { outTime: '16:40' }, refused),
  'over-a-day': () => opened(after(), CHIDI, { outDate: '2026-11-07' }, refused),
  'never-confirmed': () =>
    after({
      answers: { [CHIDI]: ['unconfirmed'], [NGOZI]: ['unconfirmed'], [TARIQ]: ['unconfirmed'] },
    }),
  'on-two-days': () =>
    after({ hours: hoursOf(rowsOnFridayToo(), { live: false, now: SATURDAY_MORNING }) }),
  'two-days': overTwoDays,
  'the-day-before': () => opened(overTwoDays(), 'ngozi.2026-11-04'),
  'own-shift': () =>
    opened(overTwoDays(), YOURS, { outTime: '23:45' }, (sheet) => answered(sheet, 'ownShift')),
} as const satisfies Record<string, () => Start>;

export type StateKey = keyof typeof STARTS;

export const STATE_KEYS = Object.keys(STARTS) as StateKey[];

export function stateKeyOf(state: string | undefined): StateKey {
  return STATE_KEYS.find((key) => key === state) ?? 'page';
}
