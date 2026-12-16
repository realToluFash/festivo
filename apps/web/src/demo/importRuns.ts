import { writtenTime } from './clock';

export interface Reversal {
  at: string;
  by: string | null;
  removed: number;
  kept: number;
}

export interface Run {
  id: string;
  ranAt: string;
  /** Null for a pasted list (sc-171854), which has no file name. */
  file: string | null;
  read: number;
  created: number;
  updated: number;
  fixed: number;
  dropped: number;
  skipped: number;
  keptForLater: number;
  /** Null once the importer's account is deleted: the run stays, by a former member. */
  by: string | null;
  arrived: number;
  removedByHand: number;
  reversed: Reversal | null;
}

export type Why = 'days' | 'start';

export type RunState =
  | { kind: 'reversible'; until: Date; why: Why }
  | { kind: 'late'; why: Why }
  | { kind: 'nothing' }
  | { kind: 'reversed'; reversal: Reversal };

const DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 30 days to the minute after the run, or the event's start, whichever comes first. */
export function deadlineOf(run: Run, startsAt: string): { at: Date; why: Why } {
  const days = new Date(Date.parse(run.ranAt) + DAYS * DAY_MS);
  const start = new Date(startsAt);

  return days.getTime() < start.getTime() ? { at: days, why: 'days' } : { at: start, why: 'start' };
}

export function toRemove(run: Run): number {
  return Math.max(run.created - run.arrived - run.removedByHand, 0);
}

/** sc-3781's three: dropped in Fix rows, skipped as already on the list, kept on this device for later. */
export function leftOut(run: Run): number {
  return run.dropped + run.skipped + run.keptForLater;
}

/** A passed deadline is said before an empty run: it holds whatever else has happened since. */
export function runState(run: Run, now: Date, startsAt: string): RunState {
  if (run.reversed != null) return { kind: 'reversed', reversal: run.reversed };
  const deadline = deadlineOf(run, startsAt);
  if (now.getTime() >= deadline.at.getTime()) return { kind: 'late', why: deadline.why };
  if (toRemove(run) === 0) return { kind: 'nothing' };

  return { kind: 'reversible', until: deadline.at, why: deadline.why };
}

export function reverseRun(run: Run, at: Date, by: string | null): Run {
  return {
    ...run,
    reversed: { at: at.toISOString(), by, removed: toRemove(run), kept: run.arrived },
  };
}

/** Undo puts the run back as it was: reversible again, with the same deadline. */
export function undoReverse(run: Run): Run {
  return { ...run, reversed: null };
}

export function newestFirst(runs: readonly Run[]): Run[] {
  return [...runs].sort((a, b) => Date.parse(b.ranAt) - Date.parse(a.ranAt));
}

export type ReverseEnds = 'removes' | 'notReversible' | 'reversed';

export const ME = 'Adaeze Obi';
export const OTHER = 'Tunde Bakare';

const figure = (count: number) => count.toLocaleString('en-GB');
const plural = (count: number, one: string, many: string) =>
  `${figure(count)} ${count === 1 ? one : many}`;

export function when(at: Date, timeZone: string, now: Date): string {
  const year = (date: Date) =>
    new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone }).format(date);
  const day = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(year(at) === year(now) ? {} : { year: 'numeric' }),
    timeZone,
  }).format(at);

  return `${day}, ${writtenTime(at, 'en-GB', timeZone)}`;
}

export const RW = {
  title: 'Imports so far',
  line: 'Each import, newest first. One can be reversed for 30 days or until the event starts, whichever comes first.',
  counts: (run: Run) =>
    [
      plural(run.read, 'row read', 'rows read'),
      `${figure(run.created)} created`,
      ...(run.updated > 0 ? [`${figure(run.updated)} updated`] : []),
      `${figure(run.fixed)} fixed`,
      `${figure(leftOut(run))} left out`,
    ].join(' · '),
  by: (by: string | null) => (by == null ? 'Run by a former member' : `Run by ${by}`),
  until: (date: string, why: Why) =>
    why === 'start'
      ? `Can be reversed until ${date}, when the event starts`
      : `Can be reversed until ${date}`,
  late: {
    days: 'Can’t be reversed: it ran more than 30 days ago. It stays here as a record. To take a guest off, remove them from the list.',
    start: 'Can’t be reversed: the event has started. It stays here as a record.',
  } satisfies Record<Why, string>,
  nothing:
    'Nothing from it is left to remove: every guest it created has arrived or been removed by hand.',
  reversed: (date: string, reversal: Reversal) =>
    `Reversed ${date} by ${reversal.by ?? 'a former member'}: ${plural(reversal.removed, 'guest', 'guests')} removed.`,
  kept: (count: number) => `${figure(count)} kept because they’ve arrived.`,
  reverse: 'Reverse this import',
  askTitle: (file: string | null) =>
    file == null ? 'Reverse the import of your pasted list?' : `Reverse the import of “${file}”?`,
  pasted: 'Pasted list',
  askLine: (count: number) =>
    `Removes exactly the ${plural(count, 'guest', 'guests')} this run created, with any replies and seats they have since. Nothing else changes.`,
  askArrived: (count: number) =>
    count === 1
      ? '1 from this run has arrived and stays on the list.'
      : `${figure(count)} from this run have arrived and stay on the list.`,
  keep: 'Keep',
  go: 'Reverse it',
  going: 'Reversing…',
  done: (removed: number) => `Import reversed: ${plural(removed, 'guest', 'guests')} removed.`,
  undone: (count: number) =>
    `Reverse undone. ${plural(count, 'guest is', 'guests are')} back, with their replies and seats.`,
  refused: {
    notReversible: {
      title: 'This import can’t be reversed any more',
      line: 'Its line below says why. Nothing was removed.',
    },
    reversed: {
      title: 'This import was reversed already',
      line: 'Someone else reversed it a moment ago. Nothing else was removed.',
    },
  } satisfies Record<Exclude<ReverseEnds, 'removes'>, { title: string; line: string }>,
} as const;

/** Six runs of the wedding, the clock at CLOCKS.rest: every state but after the start, which ?state=runsStarted shows. */
export const RUNS: readonly Run[] = [
  {
    id: 'run-6',
    ranAt: '2026-11-02T20:15:00Z',
    file: 'Tunde’s side.xlsx',
    read: 17,
    created: 12,
    updated: 3,
    fixed: 4,
    dropped: 1,
    skipped: 1,
    keptForLater: 0,
    by: OTHER,
    arrived: 2,
    removedByHand: 0,
    reversed: null,
  },
  {
    id: 'run-5',
    ranAt: '2026-10-30T11:02:00Z',
    file: 'Adaeze family.csv',
    read: 64,
    created: 60,
    updated: 0,
    fixed: 2,
    dropped: 0,
    skipped: 4,
    keptForLater: 0,
    by: ME,
    arrived: 0,
    removedByHand: 1,
    reversed: null,
  },
  {
    id: 'run-4',
    ranAt: '2026-10-24T16:40:00Z',
    file: 'Plus-ones.csv',
    read: 9,
    created: 9,
    updated: 0,
    fixed: 0,
    dropped: 0,
    skipped: 0,
    keptForLater: 0,
    by: ME,
    arrived: 0,
    removedByHand: 9,
    reversed: null,
  },
  {
    id: 'run-3',
    ranAt: '2026-10-21T14:30:00Z',
    file: 'Friends v2.xlsx',
    read: 22,
    created: 20,
    updated: 0,
    fixed: 3,
    dropped: 2,
    skipped: 0,
    keptForLater: 0,
    by: OTHER,
    arrived: 0,
    removedByHand: 0,
    reversed: { at: '2026-10-21T14:52:00Z', by: null, removed: 20, kept: 0 },
  },
  {
    id: 'run-2',
    ranAt: '2026-10-12T09:05:00Z',
    file: 'Work friends.xlsx',
    read: 31,
    created: 30,
    updated: 0,
    fixed: 1,
    dropped: 0,
    skipped: 0,
    keptForLater: 1,
    by: null,
    arrived: 0,
    removedByHand: 0,
    reversed: null,
  },
  {
    id: 'run-1',
    ranAt: '2026-09-28T19:20:00Z',
    file: 'Guest list (first go).xlsx',
    read: 140,
    created: 132,
    updated: 0,
    fixed: 6,
    dropped: 3,
    skipped: 5,
    keptForLater: 0,
    by: ME,
    arrived: 0,
    removedByHand: 0,
    reversed: null,
  },
];

/** sc-171854: a run from a pasted list, newest, named Pasted list. */
export const PASTED_RUN: Run = {
  id: 'run-7',
  ranAt: '2026-11-03T08:20:00Z',
  file: null,
  read: 7,
  created: 5,
  updated: 0,
  fixed: 2,
  dropped: 1,
  skipped: 0,
  keptForLater: 1,
  by: ME,
  arrived: 0,
  removedByHand: 0,
  reversed: null,
};

export const ARRIVED_RUN = 'run-6';
export const PLAIN_RUN = 'run-5';

export const RUNS_STATES = [
  'runs',
  'runsStarted',
  'runsReverse',
  'runsReverseArrived',
  'runsReversed',
  'runsUndone',
  'runsNotReversible',
  'runsAlreadyReversed',
  'runsPasted',
] as const;

export type RunsState = (typeof RUNS_STATES)[number];

export interface RunsStart {
  runs: readonly Run[];
  started: boolean;
  asking: string | null;
  ends: ReverseEnds;
  refused: Exclude<ReverseEnds, 'removes'> | null;
  undo: string | null;
  said: string;
}

export function runsStart(state: string, now: Date): RunsStart {
  const base: RunsStart = {
    runs: [],
    started: false,
    asking: null,
    ends: 'removes',
    refused: null,
    undo: null,
    said: '',
  };
  const runs = newestFirst(RUNS);
  const arrived = runs.find((run) => run.id === ARRIVED_RUN);

  switch (state) {
    case 'runs':
      return { ...base, runs };
    case 'runsPasted':
      return { ...base, runs: newestFirst([...RUNS, PASTED_RUN]) };
    case 'runsStarted':
      return { ...base, runs, started: true };
    case 'runsReverse':
      return { ...base, runs, asking: PLAIN_RUN };
    case 'runsReverseArrived':
      return { ...base, runs, asking: ARRIVED_RUN };
    case 'runsReversed':
      return {
        ...base,
        runs: runs.map((run) => (run.id === ARRIVED_RUN ? reverseRun(run, now, ME) : run)),
        undo: ARRIVED_RUN,
      };
    case 'runsUndone':
      return { ...base, runs, said: RW.undone(arrived == null ? 0 : toRemove(arrived)) };
    case 'runsNotReversible':
      return { ...base, runs, started: true, refused: 'notReversible' };
    case 'runsAlreadyReversed':
      return {
        ...base,
        runs: runs.map((run) =>
          run.id === PLAIN_RUN ? reverseRun(run, new Date(now.getTime() - 60000), OTHER) : run,
        ),
        refused: 'reversed',
      };
    default:
      return base;
  }
}
