import { SAMPLE } from '../samples.ts';

export const CANT_ORG = SAMPLE.organisation;

const DAY = 24 * 60;
const WEEKDAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const FIRST_DATE = { year: 2026, month: 10, day: 28 };

export const CM = {
  opens: 'This link works from 05:00 on Saturday, Nov 28.',
  opensWhy: 'It opens 12 hours before your first shift.',
  yourShifts: 'Your shifts',
  cant: 'Can’t make it',
  keep: 'Keep my shift',
  canAfterAll: 'I can make it after all',
  question: (org: string, job: string, line: string) =>
    `Tell ${org} you can’t make your ${job} shift, ${line}?`,
  told: (org: string) => `${org} has been told you can’t make it.`,
  started: 'This shift has already started, so nothing was changed.',
  over: 'This event is already over, so nothing was changed.',
  pressFor: (job: string, line: string) => `Can’t make it: ${job}, ${line}`,
  afterAllFor: (job: string, line: string) => `I can make it after all: ${job}, ${line}`,
  organiserMark: (name: string, job: string, line: string) =>
    `${name} can’t make their ${job} shift, ${line}.`,
  organiserUnmark: (name: string, job: string, line: string) =>
    `${name} can make their ${job} shift after all, ${line}.`,
  rosterLine: (job: string, line: string) => `Can’t make their ${job} shift, ${line}.`,
  chipName: (name: string) => `${name}, Can’t make it`,
} as const;

/** sc-4333's shift line: the start's weekday, the end's only on another day, and the date as well on an event over seven days; minutes from Saturday 00:00, event time. */
export function shiftLine(start: number, end: number, longEvent = false): string {
  const day = (at: number) => {
    const index = Math.floor(at / DAY);
    const weekday = WEEKDAYS[((index % 7) + 7) % 7] as string;
    if (!longEvent) return weekday;
    const date = new Date(Date.UTC(FIRST_DATE.year, FIRST_DATE.month, FIRST_DATE.day + index));

    return `${weekday} ${date.getUTCDate()} ${date.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`;
  };
  const clock = (at: number) => {
    const inDay = ((at % DAY) + DAY) % DAY;

    return `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`;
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
  /** Its start has passed: neither button is offered once the page reloads. */
  started: boolean;
}

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

const shift = (id: string, job: string, start: number, end: number): CantShift => ({
  id,
  job,
  start,
  end,
  marked: false,
  started: false,
});

export function graceShifts(count: 1 | 2 | 3): CantShift[] {
  if (count === 1) return [shift('w1', 'Waiter', h(17), h(25))];
  const two = [shift('w1', 'Waiter', h(17), h(23)), shift('bar', 'Bartender', h(23), h(25))];

  return count === 2 ? two : [shift('clear', 'Clear-down', h(34), h(37)), ...two];
}

export const lineOf = (one: CantShift) => shiftLine(one.start, one.end);

export const soonestFirst = (shifts: readonly CantShift[]) =>
  [...shifts].sort((a, b) => a.start - b.start || a.end - b.end);

export const offered = (one: CantShift, finished: boolean) => !one.started && !finished;

export const setMark = (shifts: readonly CantShift[], id: string, marked: boolean) =>
  shifts.map((one) => (one.id === id ? { ...one, marked } : one));

const dayOf = (one: CantShift) => Math.floor(one.start / DAY);

/** The reminder is for one day: its action shows while a shift starting that day is not marked. */
export function actionShown(shifts: readonly CantShift[], day = 0): boolean {
  return shifts.some((one) => dayOf(one) === day && !one.marked && !one.started);
}

/** Where the action lands: with exactly one such shift its question is open, with several none is. */
export function askOnArrival(shifts: readonly CantShift[], day = 0): string | null {
  const open = shifts.filter((one) => dayOf(one) === day && !one.marked && !one.started);

  return open.length === 1 ? (open[0] as CantShift).id : null;
}

/** What a press does against the server: a 409 after the start or once Finished, and nothing recorded. */
export type Press = { kind: 'saved' } | { kind: 'refused'; words: string };

export function pressOutcome(one: CantShift, at: { startedNow: boolean; overNow: boolean }): Press {
  if (at.overNow) return { kind: 'refused', words: CM.over };
  if (at.startedNow || one.started) return { kind: 'refused', words: CM.started };

  return { kind: 'saved' };
}

export type Where = 'closed' | 'open';

/** How the page was reached: the push's action opens the question with one shift, its tap never does. */
export type Reached = 'action' | 'tap';

export interface CantStart {
  title: string;
  what: string;
  where: Where;
  reached: Reached;
  signedIn: boolean;
  shifts: CantShift[];
  asking: string | null;
  /** The demo's clock passes this shift's start, or the event is called off, after the page was opened. */
  later: 'starts' | 'over' | null;
}

export const arrivalQuestion = (reached: Reached, shifts: readonly CantShift[]) =>
  reached === 'action' ? askOnArrival(shifts) : null;

const start = (
  o: Partial<Omit<CantStart, 'asking'>> & Pick<CantStart, 'title' | 'what'>,
): CantStart => {
  const made = {
    where: 'closed' as Where,
    reached: 'tap' as Reached,
    signedIn: true,
    shifts: graceShifts(1),
    later: null,
    ...o,
  };

  return { ...made, asking: made.signedIn ? arrivalQuestion(made.reached, made.shifts) : null };
};

const ONE = graceShifts(1);

const STATES = {
  closed: () =>
    start({
      title: 'Before it opens, from the reminder’s tap',
      what: `${CM.opens} Under it, the one shift with Can’t make it, no question open, and no back`,
    }),
  closed_ask: () =>
    start({
      title: 'Before it opens, from the reminder’s action',
      what: `The question already open: ${CM.question(CANT_ORG, (ONE[0] as CantShift).job, lineOf(ONE[0] as CantShift))}`,
      reached: 'action',
    }),
  closed_two: () =>
    start({
      title: 'Before it opens, two shifts that day',
      what: 'From the action or the tap with two shifts: no question open, each shift its own Can’t make it',
      reached: 'action',
      shifts: graceShifts(2),
    }),
  closed_many: () =>
    start({
      title: 'Before it opens, three shifts, one marked',
      what: `Soonest first. The Bartender shift reads: ${CM.told(CANT_ORG)} With I can make it after all`,
      shifts: setMark(graceShifts(3), 'bar', true),
    }),
  closed_marked: () =>
    start({
      title: 'Before it opens, the one shift marked',
      what: 'Where the reminder’s tap lands once every shift that day is marked: the push has no action',
      shifts: setMark(ONE, 'w1', true),
    }),
  closed_signed_out: () =>
    start({
      title: 'Before it opens, signed out, from the action',
      what: 'The app’s sign-in, unchanged, and nothing of the person; once signed in, the question open',
      reached: 'action',
      signedIn: false,
    }),
  closed_signed_out_tap: () =>
    start({
      title: 'Before it opens, signed out, from the tap',
      what: 'The app’s sign-in, unchanged, and nothing of the person; once signed in, the shift with no question open',
      signedIn: false,
    }),
  cant_make: () =>
    start({
      title: 'Open, from the event: Your shift with Can’t make it',
      what: 'In the app with ‹ Overview; the button under Your shift’s times',
      where: 'open',
    }),
  marked: () =>
    start({
      title: 'Open, marked',
      what: `${CM.told(CANT_ORG)} With I can make it after all, which clears it at once`,
      where: 'open',
      shifts: setMark(ONE, 'w1', true),
    }),
  cant_two: () =>
    start({
      title: 'Open, two shifts',
      what: 'The Later line has its own Can’t make it',
      where: 'open',
      shifts: graceShifts(2),
    }),
  started: () =>
    start({
      title: 'Open, pressed after the start',
      what: `${CM.started} The page reloads with no button`,
      where: 'open',
      later: 'starts',
    }),
  finished: () =>
    start({
      title: 'Open, pressed once the event is over',
      what: `${CM.over} The page reloads with no button and no mark`,
      where: 'open',
      shifts: setMark(ONE, 'w1', true),
      later: 'over',
    }),
} satisfies Record<string, () => CantStart>;

export type CantState = keyof typeof STATES;

export const CANT_STATES = Object.keys(STATES) as CantState[];

export function cantStateOf(raw: string | null | undefined): CantState | null {
  return raw != null && Object.hasOwn(STATES, raw) ? (raw as CantState) : null;
}

export function cantStart(state: CantState): CantStart {
  return STATES[state]();
}

export const nightAt = (state: CantState) => `/demo/my-night?state=${state}`;

export type PushCase = 'one' | 'two' | 'all' | 'signedOut' | 'other' | 'mark' | 'unmark';

export const PUSH_CASES: readonly PushCase[] = [
  'one',
  'two',
  'all',
  'signedOut',
  'other',
  'mark',
  'unmark',
];

export const PUSH_CASE_NAMES: Record<PushCase, string> = {
  one: 'Can’t make it: one shift that day',
  two: 'Can’t make it: two shifts that day',
  all: 'Can’t make it: every shift that day marked',
  signedOut: 'Can’t make it: signed out',
  other: 'Can’t make it: a push for another account',
  mark: 'The organiser’s push: a mark',
  unmark: 'The organiser’s push: an unmark',
};

export function pushCaseOf(raw: string | null | undefined): PushCase | null {
  return PUSH_CASES.find((one) => one === raw) ?? null;
}

export interface PushLanding {
  action: string | null;
  tap: string | null;
}

const ORGANISER_SAMPLE = { name: 'Grace Udo', job: 'Waiter', line: 'Saturday 16:00 to 23:00' };

export const STAFF_AREA = '/demo/events/evt-wed-4?area=staff&staff=smsOn&shift=cant_make';
export const EVENT_OVERVIEW = '/demo/events/evt-wed-4';

/** The tap lands on its state; the action shows only while that state has a shift that day still unmarked. */
function land(tap: CantState, action: CantState = tap): PushLanding {
  return {
    action: actionShown(cantStart(action).shifts) ? nightAt(action) : null,
    tap: nightAt(tap),
  };
}

export function pushLanding(which: PushCase, tablet: boolean): PushLanding {
  switch (which) {
    case 'one':
      return land('closed', 'closed_ask');
    case 'two':
      return land('closed_two');
    case 'all':
      return land('closed_marked');
    case 'signedOut':
      return land('closed_signed_out_tap', 'closed_signed_out');
    case 'other':
      return { action: null, tap: null };
    case 'mark':
    case 'unmark':
      return { action: null, tap: tablet ? STAFF_AREA : EVENT_OVERVIEW };
  }
}

export function organiserPush(
  which: PushCase,
  event: string,
): { title: string; line: string } | null {
  const { name, job, line } = ORGANISER_SAMPLE;
  if (which === 'mark') return { title: event, line: CM.organiserMark(name, job, line) };
  if (which === 'unmark') return { title: event, line: CM.organiserUnmark(name, job, line) };

  return null;
}

export const ORGANISER_LINE = CM.rosterLine(ORGANISER_SAMPLE.job, ORGANISER_SAMPLE.line);

export const CANT_BOARDS = [
  ...CANT_STATES.map((state) => ({
    title: `Your night · ${STATES[state]().title}`,
    what: STATES[state]().what,
    href: nightAt(state),
  })),
  ...PUSH_CASES.map((which) => ({
    title: `The reminder · ${PUSH_CASE_NAMES[which]}`,
    what:
      which === 'mark' || which === 'unmark'
        ? 'A tap opens the Staff area on a tablet and the event on a phone'
        : 'Press and hold the push for its action; a tap opens Your night',
    href: `/demo/shift-messages?kind=reminder&channel=push&cant=${which}`,
  })),
  {
    title: 'Staff area · a person marked Can’t make it',
    what: 'Grace Udo’s row: the chip on the first line under the name, and the line under the Briefing word (tablet)',
    href: STAFF_AREA,
  },
];
