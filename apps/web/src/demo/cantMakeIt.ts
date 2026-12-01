import type { DemoLink } from './settings.ts';

/** A person on the staff who can't make a shift says so from their link (sc-112434): Bisi's two Door shifts, Saturday 7 Nov. */
export const CANT_ORG = 'Lumen Feiras';
export const OPENS = 'This link works from 04:30 on Saturday, Nov 7.';

const DAY = 24 * 60;
const WEEKDAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const FIRST_DATE = { year: 2026, month: 10, day: 7 };

export const CM = {
  yourShifts: 'Your shifts',
  cant: 'Can’t make it',
  keep: 'Keep my shift',
  canAfterAll: 'I can make it after all',
  question: (org: string, job: string, line: string) =>
    `Tell ${org} you can’t make your ${job} shift, ${line}?`,
  told: (org: string) => `${org} has been told you can’t make it.`,
  /** Signed out, the API withholds the organisation's name (sc-3912); proposed to [pm], not yet settled. */
  toldSignedOut: 'The organiser has been told you can’t make it.',
  started: 'This shift has already started, so nothing was changed.',
  over: 'This event is already over, so nothing was changed.',
  shiftOf: (job: string, line: string) => `${job}, ${line}`,
  pressFor: (job: string, line: string) => `Can’t make it: ${job}, ${line}`,
  afterAllFor: (job: string, line: string) => `I can make it after all: ${job}, ${line}`,
  demoStarts: 'Demo: this page was opened at 16:55, and the shift started at 17:00.',
  demoOver: 'Demo: this page was opened before the organiser called the event off.',
  demoOrganiser: 'Demo: what the organiser sees',
  demoJobs: 'Jobs and shifts, the chip and Coverage',
  demoRoster: 'Roster, the line',
} as const;

export function clock(at: number): string {
  const inDay = ((at % DAY) + DAY) % DAY;

  return `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`;
}

/** sc-4333's shift line: the start's weekday, the end's only on another day, and the date as well on an event over seven days; minutes from Saturday 00:00, event time. */
export function shiftLine(start: number, end: number, longEvent = false): string {
  const day = (at: number) => {
    const index = Math.floor(at / DAY);
    const weekday = WEEKDAYS[((index % 7) + 7) % 7] as string;
    if (!longEvent) return weekday;
    const date = new Date(Date.UTC(FIRST_DATE.year, FIRST_DATE.month, FIRST_DATE.day + index));

    return `${weekday} ${date.getUTCDate()} ${date.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`;
  };
  const sameDay = Math.floor(start / DAY) === Math.floor(end / DAY);

  return `${day(start)} ${clock(start)} to ${sameDay ? '' : `${day(end)} `}${clock(end)}`;
}

export interface CantShift {
  id: string;
  job: string;
  start: number;
  end: number;
  marked: boolean;
  /** The demo's clock has passed its start: neither button is offered once the page reloads. */
  started: boolean;
}

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

export function bisiShifts(): CantShift[] {
  return [
    { id: 'door1', job: 'Door', start: h(16, 30), end: h(21), marked: false, started: false },
    { id: 'door2', job: 'Door', start: h(23), end: h(26), marked: false, started: false },
  ];
}

export function graceShifts(count: 1 | 2 | 3 = 1): CantShift[] {
  if (count === 3)
    return [
      { id: 'w1', job: 'Waiter', start: h(17), end: h(21), marked: false, started: false },
      { id: 'bar', job: 'Bartender', start: h(21), end: h(23), marked: false, started: false },
      { id: 'door', job: 'Door', start: h(23), end: h(25), marked: false, started: false },
    ];

  return count === 2
    ? [
        { id: 'w1', job: 'Waiter', start: h(17), end: h(23), marked: false, started: false },
        { id: 'bar', job: 'Bartender', start: h(23), end: h(25), marked: false, started: false },
      ]
    : [{ id: 'w1', job: 'Waiter', start: h(17), end: h(25), marked: false, started: false }];
}

export const lineOf = (shift: CantShift) => shiftLine(shift.start, shift.end);

export const soonestFirst = (shifts: readonly CantShift[]) =>
  [...shifts].sort((a, b) => a.start - b.start || a.end - b.end);

export const offered = (shift: CantShift, finished: boolean) => !shift.started && !finished;

export const setMark = (shifts: readonly CantShift[], id: string, marked: boolean) =>
  shifts.map((one) => (one.id === id ? { ...one, marked } : one));

/** What a press does against the server: a 409 after the start or once Finished, and nothing recorded. */
export type Press = { kind: 'saved' } | { kind: 'refused'; words: string };

export function pressOutcome(
  shift: CantShift,
  at: { startedNow: boolean; overNow: boolean },
): Press {
  if (at.overNow) return { kind: 'refused', words: CM.over };
  if (at.startedNow || shift.started) return { kind: 'refused', words: CM.started };

  return { kind: 'saved' };
}

export type Where = 'closed' | 'open';

export interface CantStart {
  name: string;
  where: Where;
  signedIn: boolean;
  shifts: CantShift[];
  asking: string | null;
  /** The demo's clock moves past this shift's start, or the event is called off, after the page was opened. */
  later: 'starts' | 'over' | null;
}

const start = (o: Partial<CantStart> & Pick<CantStart, 'name'>): CantStart => ({
  where: 'closed',
  signedIn: true,
  shifts: bisiShifts(),
  asking: null,
  later: null,
  ...o,
});

const STATES = {
  closed: () =>
    start({ name: 'Before the link opens: the shifts, soonest first, each with Can’t make it' }),
  closedSignedOut: () =>
    start({
      name: 'Before the link opens, signed out: Can’t make it signs in first',
      signedIn: false,
    }),
  closedSignedOutMarked: () =>
    start({
      name: 'Before the link opens, signed out, a shift marked: told without the organiser’s name; I can make it after all signs in first',
      signedIn: false,
      shifts: setMark(bisiShifts(), 'door1', true),
    }),
  question: () => start({ name: 'The question, asked once', asking: 'door1' }),
  marked: () =>
    start({
      name: 'Marked: told, with I can make it after all',
      shifts: setMark(bisiShifts(), 'door1', true),
    }),
  bothMarked: () =>
    start({
      name: 'Two shifts, each marked on its own',
      shifts: setMark(setMark(bisiShifts(), 'door1', true), 'door2', true),
    }),
  open: () =>
    start({
      name: 'The link open: Can’t make it under Your shift',
      where: 'open',
      shifts: graceShifts(),
    }),
  openMarked: () =>
    start({
      name: 'The link open, the shift marked',
      where: 'open',
      shifts: setMark(graceShifts(), 'w1', true),
    }),
  openTwo: () =>
    start({
      name: 'The link open, two shifts: the Later line has its own',
      where: 'open',
      shifts: graceShifts(2),
    }),
  openThree: () =>
    start({
      name: 'The link open, three shifts: a Later line for each further shift, each with its own',
      where: 'open',
      shifts: graceShifts(3),
    }),
  startedPress: () =>
    start({
      name: 'Pressed on a page opened before the start: refused, and the page reloads',
      where: 'open',
      shifts: graceShifts(),
      later: 'starts',
    }),
  overPress: () =>
    start({
      name: 'Pressed on a page opened before the event was called off: refused, and the page reloads',
      where: 'open',
      shifts: setMark(graceShifts(), 'w1', true),
      later: 'over',
    }),
} satisfies Record<string, () => CantStart>;

export type CantStateName = keyof typeof STATES;

export const CANT_STATES = Object.keys(STATES) as CantStateName[];

export function cantStart(raw: string | null): CantStart {
  const name: CantStateName =
    raw != null && Object.hasOwn(STATES, raw) ? (raw as CantStateName) : 'closed';

  return STATES[name]();
}

export const cantAt = (state: CantStateName, shift?: string) =>
  `/demo/staff-link/cant-make-it?state=${state}${shift == null ? '' : `&shift=${shift}`}`;

export const backToQuestion = (shift: string) => cantAt('question', shift);

/** After the sign-in an I can make it after all press asked for: the same shift, still marked, now naming the organiser. */
export const backToMarked = (shift: string) =>
  `/demo/staff-link/cant-make-it?state=marked&at=${shift}`;

const link = (state: CantStateName): DemoLink => ({
  to: cantAt(state),
  name: STATES[state]().name,
});

export const CANT_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The person’s staff link · 390 first, one column wider',
    states: (
      [
        'closed',
        'closedSignedOut',
        'closedSignedOutMarked',
        'question',
        'marked',
        'bothMarked',
        'open',
        'openMarked',
        'openTwo',
        'openThree',
        'startedPress',
        'overPress',
      ] as const
    ).map(link),
  },
];
