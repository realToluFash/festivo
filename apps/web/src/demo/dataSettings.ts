import { shortTimeZoneName } from '@soirely/domain';

import { writtenTime } from './clock.ts';
import type { Load } from './members.ts';
import { SAMPLE } from './rules.ts';
import { VIEWERS, type Viewer } from './settings.ts';

export const PERIODS = ['Off', '30 days', '90 days', '180 days', '365 days'] as const;
export type Period = (typeof PERIODS)[number];
export type OnPeriod = Exclude<Period, 'Off'>;

export const ON_PERIODS: readonly OnPeriod[] = ['30 days', '90 days', '180 days', '365 days'];

const DAY_MS = 24 * 60 * 60 * 1000;
const NOTICE_MS = 7 * DAY_MS;
const DAYS: Record<OnPeriod, number> = {
  '30 days': 30,
  '90 days': 90,
  '180 days': 180,
  '365 days': 365,
};

/** When it was ended, or its scheduled `closesAt` if nobody ended it. */
export interface PastEvent {
  id: string;
  name: string;
  endedAt: string;
  /** What a fixed run erases for it (sc-206777). Unset: the notice named guests alone. */
  due?: Due;
  /** Names of who acted during service are still to erase (sc-207713), and whether How service went can be read for them. */
  service?: ServiceReport;
  /** Who recorded its arrivals, or added a guest at the door, is still to erase (sc-210692). */
  door?: true;
  /** Its staff data is those service or door names alone: its staffing went in an earlier run, or it never had any. */
  attributionOnly?: true;
}

export type Due = 'guests' | 'staff' | 'both';

/** Service ends with its event, so one that is due lacks a report only where nobody started service. */
export type ServiceReport = 'ready' | 'neverStarted';

export interface Hold {
  event: PastEvent;
  by: string;
  at: string;
  reason: string;
}

export const PAST_EVENTS: readonly PastEvent[] = [
  { id: 'adunni', name: 'Adunni & Femi’s wedding', endedAt: '2026-03-14T23:00:00+01:00' },
  { id: 'lumen', name: 'Lumen Studio launch', endedAt: '2026-06-20T22:00:00+01:00' },
  { id: 'harvest', name: 'Harvest supper', endedAt: '2026-09-05T21:30:00+01:00' },
  { id: 'bisi', name: 'Bisi’s birthday', endedAt: '2026-10-10T23:30:00+01:00' },
];

/** Events old enough for a 365-day run: they end within the week before the run's instant, a year back. */
export const YEAR_OLD_EVENTS: readonly PastEvent[] = [
  { id: 'kemi', name: 'Kemi & Dayo’s wedding', endedAt: '2025-10-18T22:00:00+01:00' },
  { id: 'harbour', name: 'Harbour Gallery opening', endedAt: '2025-10-22T21:30:00+01:00' },
];

/** One event of each kind: its guests and staff due, its guests alone, and its staff alone, whose guests went in an earlier run. */
export const STAFFED_EVENTS: readonly PastEvent[] = [
  {
    id: 'engagement',
    name: 'Ada & Kunle’s engagement',
    endedAt: '2025-08-16T22:30:00+01:00',
    due: 'staff',
  },
  ...YEAR_OLD_EVENTS.map((one): PastEvent => ({
    ...one,
    due: one.id === 'kemi' ? 'both' : 'guests',
  })),
];

/** The same run with service names due (sc-207713): with the rest of the staff data, alone, and alone with no report to download, its guest requests taken though nobody started service. */
export const SERVED_EVENTS: readonly PastEvent[] = [
  ...STAFFED_EVENTS.map((one): PastEvent => {
    if (one.due === 'staff') return { ...one, service: 'ready', attributionOnly: true };

    return one.due === 'both' ? { ...one, service: 'ready' } : one;
  }),
  {
    id: 'lagoon',
    name: 'Lagoon supper club',
    endedAt: '2025-09-20T22:00:00+01:00',
    due: 'staff',
    service: 'neverStarted',
    attributionOnly: true,
  },
];

const DOOR_ONLY_EVENT: PastEvent = {
  id: 'marina',
  name: 'Marina House open day',
  endedAt: '2025-09-27T18:00:00+01:00',
  due: 'staff',
  door: true,
  attributionOnly: true,
};

/** The same run with door names due (sc-210692): with every other kind, and alone. */
export const DOOR_EVENTS: readonly PastEvent[] = [
  ...SERVED_EVENTS.filter((one) => one.service !== 'neverStarted').map((one): PastEvent =>
    one.due === 'both' ? { ...one, door: true } : one,
  ),
  DOOR_ONLY_EVENT,
];

/** Door and service names with no other staff data: both on one event, and each alone. */
const DOOR_SERVICE_EVENTS: readonly PastEvent[] = [
  ...SERVED_EVENTS.filter((one) => one.attributionOnly === true).map((one): PastEvent =>
    one.service === 'ready' ? { ...one, door: true } : one,
  ),
  DOOR_ONLY_EVENT,
];

/** Guests and door names due on an event with no roster, beside one with its guests alone. */
const DOOR_GUEST_EVENTS: readonly PastEvent[] = YEAR_OLD_EVENTS.map((one): PastEvent =>
  one.id === 'kemi'
    ? { ...one, due: 'both', door: true, attributionOnly: true }
    : { ...one, due: 'guests' },
);

const HELD_EVENT: PastEvent = {
  id: 'tola',
  name: 'Tola & Seun’s wedding',
  endedAt: '2026-02-07T23:00:00+01:00',
};

export const SAMPLE_HOLD: Hold = {
  event: HELD_EVENT,
  by: VIEWERS.julien.name,
  at: '2026-10-16T11:05:00+01:00',
  reason: 'The caterer’s claim is still open.',
};

export const LONG_HOLD: Hold = {
  ...SAMPLE_HOLD,
  reason:
    'Mesa Viva Catering’s claim MV-2026-0412 for Tola & Seun’s wedding is still open. Their lawyer has asked us to keep the whole guest list, with every name, email address and mobile number, until the claim is settled, because the dispute turns on who was served at the second sitting and which guests were moved to the overflow tables. Our insurer, Atlântico Seguros, wants the same records for its own review, reference ATS-88213. Please keep everything until both are closed.',
};

export const TOO_LONG_REASON = `${LONG_HOLD.reason.replace('Tola & Seun’s', 'Adunni & Femi’s')} Ask Folake before anyone releases it.`;

/** Each run is one instant: the instant its notice is sent, plus 7 × 24 hours. */
export function runAfter(noticeAt: string): string {
  return new Date(new Date(noticeAt).getTime() + NOTICE_MS).toISOString();
}

/** Those whose end plus the period is at or before the run's instant, less any held back. */
export function eventsInRun(
  events: readonly PastEvent[],
  period: OnPeriod,
  runAt: string,
  held: readonly Hold[],
): PastEvent[] {
  const run = new Date(runAt).getTime();

  return events
    .filter((event) => new Date(event.endedAt).getTime() + DAYS[period] * DAY_MS <= run)
    .filter((event) => !held.some((hold) => hold.event.id === event.id))
    .sort((one, other) => one.endedAt.localeCompare(other.endedAt));
}

/** The reader's own zone by sc-868's rule, named as CLDR names it (sc-138899), or labelled UTC for an account with none. */
export type ReaderZone = 'Europe/London' | 'Europe/Paris' | null;

function dayWords(at: string, zone: ReaderZone, locale: string, year = false): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    ...(year ? { year: 'numeric' } : {}),
    timeZone: zone ?? 'UTC',
  }).format(new Date(at));
}

export function instantWords(at: string, zone: ReaderZone, locale: string): string {
  return `${dayWords(at, zone, locale)} at ${writtenTime(at, locale, zone ?? 'UTC')} ${shortTimeZoneName(at, zone)}`;
}

export function endedWords(event: PastEvent, zone: ReaderZone, locale: string): string {
  return `Ended ${dayWords(event.endedAt, zone, locale, true)}`;
}

export function runLines(event: PastEvent, zone: ReaderZone, locale: string): string[] {
  return [
    endedWords(event, zone, locale),
    ...(event.due == null ? [] : [DATA_WORDS.due[event.due]]),
    ...(event.door === true ? [DATA_WORDS.doorGone] : []),
    ...(event.service == null ? [] : [DATA_WORDS.serviceWords[event.service]]),
  ];
}

export interface RunGuidance {
  guests: boolean;
  /** Names, hours and pay, which Export all data holds. */
  staffing: boolean;
  service: boolean;
}

/** What the foot of a fixed run explains: service and door names are not in Export all data, so a run of those alone never points there (sc-207713, sc-210692). */
export function runGuidance(run: readonly PastEvent[]): RunGuidance {
  return {
    guests: run.some((one) => one.due !== 'staff'),
    staffing: run.some(
      (one) => (one.due === 'staff' || one.due === 'both') && one.attributionOnly !== true,
    ),
    service: run.some((one) => one.service != null),
  };
}

export function nextRunLine(runAt: string, zone: ReaderZone, locale: string): string {
  return `Next run · ${instantWords(runAt, zone, locale)}`;
}

export const REASON_MOST = 500;

export const DATA_WORDS = {
  title: 'Delete guest data after an event',
  setting: 'Delete guest data after an event',
  howLong: 'How long',
  counted:
    'Counted from the event’s end: when it was ended, or its scheduled end if nobody ended it.',
  ownerOnly: 'Only an owner can change this.',
  locked: 'Locked',
  contact: 'Contact Soirely about Enterprise',
  contactTold: 'Contacting Soirely has its own design.',
  choose: 'Choose a period',
  ask: 'Delete guest data?',
  turnOn: 'Turn on',
  change: 'Change',
  samePeriod: 'This is the period in force. Nothing changes.',
  emailedNow: 'Owners and admins are emailed now.',
  emailedLater: 'Owners and admins are emailed 7 days before any run with events in it.',
  gone: 'Erased details can’t come back.',
  emptyRun: 'No event is in this run.',
  emptyRunLine: 'It sends no notice and erases nothing.',
  holdFoot:
    'Holding an event back keeps it out of every run until an owner or an admin releases it.',
  holdBack: 'Hold back',
  held: 'Held back',
  release: 'Release',
  releaseFoot: 'A released event is named in the next notice and erased in that run.',
  holdTitle: 'Hold back?',
  holdLine: 'It stays out of every run until an owner or an admin releases it.',
  reason: 'Reason',
  reasonHelp: `Owners and admins see who held it, when and why. Up to ${REASON_MOST} characters.`,
  reasonBlank: 'Enter a reason. Nothing is held back without one.',
  reasonLong: `Shorten the reason to ${REASON_MOST} characters or fewer.`,
  keptFoot: 'Switched off and kept as it was. It comes back on with Enterprise.',
  fixedFoot: 'On Enterprise, an owner chooses how long and can hold an event back.',
  exportFirst: 'To keep a guest list first, use Export on the event’s Guests page.',
  due: {
    both: 'Guest and staff data',
    guests: 'Guest data',
    staff: 'Staff data',
  } satisfies Record<Due, string>,
  staffGone:
    'Staff data is names, hours for each person, individual pay and the names on schedule items. An hours total stays only where it can’t show who worked.',
  staffServiceGone:
    'Staff data includes staff names, each person’s hours and pay, names assigned to schedule items and records of who did what during service. This includes who handled guest requests, plates, trays and run-outs. We keep the event’s total hours worked only if it cannot reveal who worked. The service history stays, including times and reasons.',
  doorGone:
    'We will erase the details that identify who recorded arrivals for guests and their companions or added guests at the door. Arrival records and times will stay.',
  serviceReport: 'How service went',
  serviceWords: {
    ready:
      'To keep the staff names shown in the service report, open the event on the web. Go to Overview › How service went and select Download CSV before the run.',
    neverStarted:
      'There is no service report to download. We will still erase the staff names recorded for this event.',
  } satisfies Record<ServiceReport, string>,
  staffOwner:
    'To keep staff records first, export all data before the run. The archive downloads once, within 24 hours of being ready.',
  staffAdmin: 'To keep staff records first, ask an owner to export all data before the run.',
  heldKept: 'Kept as they were, and can be released again on Enterprise.',
  discard: 'Discard your reason?',
  keepEditing: 'Keep editing',
  discardVerb: 'Discard',
  loading: 'Loading guest data settings…',
  failed: 'We could not load guest data settings.',
  failedLine: 'Check your connection and try again.',
  tryAgain: 'Try again',
} as const;

export function heldLine(hold: Hold, zone: ReaderZone, locale: string): string {
  return `Held by ${hold.by} · ${instantWords(hold.at, zone, locale)}`;
}

/** The question's sentence, in its three wordings, true as of the run: an event can cross the period in the notice's week (pm, 8 Nov). */
export function firstRunLine(count: number, period: OnPeriod, when: string): string {
  const before = `at least ${period} before the first run, on ${when}`;

  if (count === 0) return `No event will have ended ${before}, so it erases nothing yet.`;
  if (count === 1) return `1 event will have ended ${before}, so its guests are in it.`;

  return `${count} events will have ended ${before}, so their guests are in it.`;
}

export interface Question {
  line: string;
  events: readonly PastEvent[];
  emailed: string;
  replaces: string | null;
  verb: string;
}

/** A first run with no events sends no notice, so with none the question does not say anyone is emailed now. */
export function questionOf(
  page: DataPage,
  picked: OnPeriod,
  zone: ReaderZone,
  locale: string,
): Question {
  const runAt = runAfter(page.clock);
  const events = eventsInRun(page.events, picked, runAt, page.held);

  return {
    line: firstRunLine(events.length, picked, instantWords(runAt, zone, locale)),
    events,
    emailed: events.length === 0 ? DATA_WORDS.emailedLater : DATA_WORDS.emailedNow,
    replaces:
      page.runAt == null
        ? null
        : `It replaces the run on ${instantWords(page.runAt, zone, locale)}.`,
    verb: page.period === 'Off' ? DATA_WORDS.turnOn : DATA_WORDS.change,
  };
}

export interface DataPage {
  plan: 'enterprise' | 'free';
  leftEnterpriseAt: string | null;
  period: Period;
  clock: string;
  runAt: string | null;
  run: readonly PastEvent[];
  events: readonly PastEvent[];
  held: readonly Hold[];
  said: string | null;
  /** sc-206777: the fixed run erases staffing as well as guests. */
  staffToo?: boolean;
}

/** Turning it on or changing the period sends the notice now, so the run is 7 × 24 hours from now and replaces any noticed before. */
export function withPeriod(page: DataPage, period: OnPeriod): DataPage {
  const runAt = runAfter(page.clock);

  return {
    ...page,
    period,
    runAt,
    run: eventsInRun(page.events, period, runAt, page.held),
    said: null,
  };
}

export function turnedOff(page: DataPage): DataPage {
  return {
    ...page,
    period: 'Off',
    runAt: null,
    run: [],
    said: 'Turned off. The next run is cancelled.',
  };
}

export function isBlank(reason: string): boolean {
  return reason.trim() === '';
}

export function reasonFault(reason: string): 'blank' | 'long' | null {
  if (isBlank(reason)) return 'blank';

  return [...reason.trim()].length > REASON_MOST ? 'long' : null;
}

export function heldBack(page: DataPage, event: PastEvent, reason: string, by: string): DataPage {
  return {
    ...page,
    run: page.run.filter((one) => one.id !== event.id),
    held: [...page.held, { event, by, at: page.clock, reason: reason.trim() }],
    said: `Held back. ${event.name} stays out of every run until an owner or an admin releases it.`,
  };
}

/** A run erases only what its notice named, so a released event waits for the next notice, sent at this run's instant. */
export function released(page: DataPage, hold: Hold, zone: ReaderZone, locale: string): DataPage {
  const left = page.held.filter((one) => one.event.id !== hold.event.id);

  return {
    ...page,
    held: left,
    said:
      page.runAt == null
        ? `Released. ${hold.event.name} is no longer held back.`
        : `Released. ${hold.event.name} is named in the next notice, on ${instantWords(page.runAt, zone, locale)}, and erased in the run on ${instantWords(runAfter(page.runAt), zone, locale)}.`,
  };
}

/** Never on Enterprise (sc-150569): 365 days, read only. Having left Enterprise, with anything or with it Off, is what keeps an organisation out: `leftEnterpriseAt`, not the period. */
export function isFixed(page: Pick<DataPage, 'plan' | 'leftEnterpriseAt'>): boolean {
  return page.plan === 'free' && page.leftEnterpriseAt == null;
}

/** Left Enterprise with a period or a held event: sc-30194's downgraded state, the API's `plan` `left`. One that left with it Off and nothing held reads Off and "Available on Enterprise". */
export function keptOnLeaving(
  page: Pick<DataPage, 'plan' | 'leftEnterpriseAt' | 'period' | 'held'>,
): boolean {
  return (
    page.plan !== 'enterprise' &&
    page.leftEnterpriseAt != null &&
    (page.period !== 'Off' || page.held.length > 0)
  );
}

export interface CardWords {
  says: string;
  line: string;
  step: 'choose' | 'contact' | null;
}

function runCount(count: number): string {
  if (count === 0) return 'No event is in the next run.';

  return count === 1 ? '1 event is in the next run.' : `${count} events are in the next run.`;
}

export function cardOf(
  page: DataPage,
  viewer: Pick<Viewer, 'owns'>,
  zone: ReaderZone,
  locale: string,
): CardWords {
  if (keptOnLeaving(page) && page.leftEnterpriseAt != null)
    return {
      says: 'Guests’ details are kept after an event',
      line: `Switched off on ${dayWords(page.leftEnterpriseAt, zone, locale)}, when ${SAMPLE.organisation} left Enterprise. The period and the held events are kept as they were, and retention comes back on with Enterprise.`,
      step: null,
    };
  if (isFixed(page))
    return {
      says: `${page.staffToo === true ? 'Guest and staff details' : 'Guests’ details'} are erased ${page.period} after an event ends`,
      line: DATA_WORDS.emailedLater,
      step: null,
    };
  if (page.plan !== 'enterprise')
    return {
      says: 'Available on Enterprise',
      line: 'On Enterprise, an owner sets how long guests’ details are kept after an event, and Soirely erases them on time.',
      step: 'contact',
    };
  if (page.period === 'Off')
    return {
      says: 'Guests’ details are kept after an event',
      line:
        page.said ??
        (viewer.owns
          ? 'Choose how long, and Soirely erases them on time, after a week’s notice.'
          : 'Only an owner can turn this on.'),
      step: viewer.owns ? 'choose' : null,
    };

  return {
    says: `Guests’ details are erased ${page.period} after an event ends`,
    line: page.said ?? runCount(page.run.length),
    step: null,
  };
}

export type Refusal = 'owner_required' | 'plan_required';

export const REFUSALS: Record<Refusal, { title: string; line: string }> = {
  owner_required: { title: 'Only an owner can change this.', line: 'Nothing changed.' },
  plan_required: { title: 'Available on Enterprise', line: 'Nothing changed.' },
};

export interface RefusalWords {
  title: string;
  line: string;
}

/** Turn off and Release have no dialog, and the redrawn page may no longer show the control, so their refusal is said on the card. */
export function pageRefusal(refusal: Refusal | 'not_held', event: PastEvent): RefusalWords {
  if (refusal === 'not_held')
    return { title: 'Already released', line: `${event.name} is no longer held back.` };

  return REFUSALS[refusal];
}

export function holdRefusal(
  refusal: 'plan_required' | 'not_in_next_run',
  event: PastEvent,
): RefusalWords {
  if (refusal === 'plan_required')
    return { title: REFUSALS.plan_required.title, line: 'Nothing was held back.' };

  return {
    title: 'No longer in the next run',
    line: `${event.name} is no longer in the next run, so nothing was held back.`,
  };
}

export interface DataStart {
  load: Load;
  page: DataPage;
  asking: OnPeriod | null;
  holding: PastEvent | null;
  reason: string;
  pressed: boolean;
  refusal: Refusal | null;
  cardRefusal: RefusalWords | null;
  holdRefused: RefusalWords | null;
  zone: ReaderZone;
}

const OFF_CLOCK = '2026-10-17T14:20:00+01:00';
const ON_CLOCK = '2026-10-19T10:12:00+01:00';
const NOTICE_AT = '2026-10-17T14:20:00+01:00';
export const LEFT_ENTERPRISE_AT = '2026-10-18T09:30:00+01:00';

const OFF_PAGE: DataPage = {
  plan: 'enterprise',
  leftEnterpriseAt: null,
  period: 'Off',
  clock: OFF_CLOCK,
  runAt: null,
  run: [],
  events: PAST_EVENTS,
  held: [],
  said: null,
};

function onPage(period: OnPeriod, held: readonly Hold[]): DataPage {
  const events = held.length === 0 ? PAST_EVENTS : [...PAST_EVENTS, HELD_EVENT];
  const runAt = runAfter(NOTICE_AT);

  return {
    ...OFF_PAGE,
    clock: ON_CLOCK,
    period,
    runAt,
    run: eventsInRun(events, period, runAt, held),
    events,
    held,
  };
}

/** sc-150569's rule: every never-Enterprise organisation runs at 365 days, on the same weekly instants, with no hold. */
function fixedPage(events: readonly PastEvent[], staffToo = false): DataPage {
  const runAt = runAfter(NOTICE_AT);

  return {
    ...OFF_PAGE,
    plan: 'free',
    clock: ON_CLOCK,
    period: '365 days',
    runAt,
    run: eventsInRun(events, '365 days', runAt, []),
    events,
    staffToo,
  };
}

function servicePage(service: ServiceReport): DataPage {
  const due = SERVED_EVENTS.filter(
    (one) => one.attributionOnly === true && one.service === service,
  );

  return fixedPage([...PAST_EVENTS, ...due], true);
}

/** Drawn as Julien, an admin: rt_refused_owner_page is an owner demoted in another tab, so the page redraws as an admin's. */
export const AS_ADMIN = ['not_owner', 'rt_refused_owner_page'];

export function dataViewerKey(as: string | null, state: string): string | null {
  return AS_ADMIN.includes(state) ? VIEWERS.julien.key : as;
}

/** The reader's own zone (sc-868): Julien, an admin, reads in Paris; everyone else here in London. */
export function zoneFor(viewer: Pick<Viewer, 'key'>): ReaderZone {
  return viewer.key === VIEWERS.julien.key ? 'Europe/Paris' : 'Europe/London';
}

export function zoneOf(viewer: Pick<Viewer, 'key'>, state: string): ReaderZone {
  if (state === 'rt_on_utc') return null;

  return zoneFor(viewer);
}

export const DATA_STATES = [
  'rt_off',
  'rt_locked',
  'rt_confirm',
  'rt_confirm_one',
  'rt_confirm_none',
  'rt_change',
  'rt_on',
  'rt_on_empty',
  'rt_on_utc',
  'rt_hold',
  'rt_hold_blank',
  'rt_hold_long',
  'rt_held',
  'rt_held_long',
  'not_owner',
  'rt_released',
  'rt_turned_off',
  'rt_off_held',
  'rt_off_released',
  'rt_downgraded',
  'rt_fixed',
  'rt_fixed_empty',
  'rt_staff_mixed',
  'rt_staff_only',
  'rt_staff_empty',
  'rt_staff_service_mixed',
  'rt_staff_service_only',
  'rt_staff_service_no_report',
  'rt_staff_door_mixed',
  'rt_staff_door_only',
  'rt_staff_door_service',
  'rt_staff_door_guests',
  'rt_refused_owner',
  'rt_refused_plan',
  'rt_refused_owner_page',
  'rt_refused_plan_page',
  'rt_release_gone',
  'rt_hold_refused_plan',
  'rt_hold_gone',
  'loading',
  'failed',
] as const;

export function dataStart(state: string, viewer: Pick<Viewer, 'key'>, locale: string): DataStart {
  const zone = zoneOf(viewer, state);
  const rest = {
    load: 'loaded',
    asking: null,
    holding: null,
    reason: '',
    pressed: false,
    refusal: null,
    cardRefusal: null,
    holdRefused: null,
    zone,
  } as const;
  const on = onPage('90 days', []);
  const held = onPage('90 days', [SAMPLE_HOLD]);
  const offHeld = { ...turnedOff(held), said: null };
  const downgraded: DataPage = {
    ...held,
    plan: 'free',
    leftEnterpriseAt: LEFT_ENTERPRISE_AT,
    runAt: null,
    run: [],
  };
  const firstInRun = PAST_EVENTS[0] as PastEvent;

  switch (state) {
    case 'rt_locked':
      return { ...rest, page: { ...OFF_PAGE, plan: 'free', leftEnterpriseAt: LEFT_ENTERPRISE_AT } };
    case 'rt_confirm':
      return { ...rest, page: OFF_PAGE, asking: '90 days' };
    case 'rt_confirm_one':
      return { ...rest, page: OFF_PAGE, asking: '180 days' };
    case 'rt_confirm_none':
      return { ...rest, page: OFF_PAGE, asking: '365 days' };
    case 'rt_change':
      return { ...rest, page: on, asking: '180 days' };
    case 'rt_on':
    case 'rt_on_utc':
      return { ...rest, page: on };
    case 'rt_on_empty':
      return { ...rest, page: onPage('365 days', []) };
    case 'rt_hold':
      return { ...rest, page: on, holding: PAST_EVENTS[0] ?? null };
    case 'rt_hold_blank':
      return { ...rest, page: on, holding: PAST_EVENTS[0] ?? null, pressed: true };
    case 'rt_hold_long':
      return {
        ...rest,
        page: on,
        holding: PAST_EVENTS[0] ?? null,
        reason: TOO_LONG_REASON,
        pressed: true,
      };
    case 'rt_held':
    case 'not_owner':
      return { ...rest, page: held };
    case 'rt_held_long':
      return { ...rest, page: onPage('90 days', [LONG_HOLD]) };
    case 'rt_released':
      return { ...rest, page: released(held, SAMPLE_HOLD, zone, locale) };
    case 'rt_turned_off':
      return { ...rest, page: turnedOff(on) };
    case 'rt_off_held':
      return { ...rest, page: offHeld };
    case 'rt_off_released':
      return { ...rest, page: released(offHeld, SAMPLE_HOLD, zone, locale) };
    case 'rt_downgraded':
      return { ...rest, page: downgraded };
    case 'rt_fixed':
      return { ...rest, page: fixedPage([...PAST_EVENTS, ...YEAR_OLD_EVENTS]) };
    case 'rt_fixed_empty':
      return { ...rest, page: fixedPage(PAST_EVENTS) };
    case 'rt_staff_mixed':
      return { ...rest, page: fixedPage([...PAST_EVENTS, ...STAFFED_EVENTS], true) };
    case 'rt_staff_only':
      return {
        ...rest,
        page: fixedPage(
          [...PAST_EVENTS, ...STAFFED_EVENTS.filter((one) => one.due === 'staff')],
          true,
        ),
      };
    case 'rt_staff_empty':
      return { ...rest, page: fixedPage(PAST_EVENTS, true) };
    case 'rt_staff_service_mixed':
      return { ...rest, page: fixedPage([...PAST_EVENTS, ...SERVED_EVENTS], true) };
    case 'rt_staff_service_only':
      return { ...rest, page: servicePage('ready') };
    case 'rt_staff_service_no_report':
      return { ...rest, page: servicePage('neverStarted') };
    case 'rt_staff_door_mixed':
      return { ...rest, page: fixedPage([...PAST_EVENTS, ...DOOR_EVENTS], true) };
    case 'rt_staff_door_only':
      return {
        ...rest,
        page: fixedPage([...PAST_EVENTS, DOOR_ONLY_EVENT], true),
      };
    case 'rt_staff_door_service':
      return { ...rest, page: fixedPage([...PAST_EVENTS, ...DOOR_SERVICE_EVENTS], true) };
    case 'rt_staff_door_guests':
      return { ...rest, page: fixedPage([...PAST_EVENTS, ...DOOR_GUEST_EVENTS], true) };
    case 'rt_refused_owner':
      return { ...rest, page: OFF_PAGE, asking: '90 days', refusal: 'owner_required' };
    case 'rt_refused_plan':
      return { ...rest, page: OFF_PAGE, asking: '90 days', refusal: 'plan_required' };
    case 'rt_refused_owner_page':
      return { ...rest, page: held, cardRefusal: pageRefusal('owner_required', firstInRun) };
    case 'rt_refused_plan_page':
      return { ...rest, page: downgraded, cardRefusal: pageRefusal('plan_required', firstInRun) };
    case 'rt_release_gone':
      return { ...rest, page: on, cardRefusal: pageRefusal('not_held', SAMPLE_HOLD.event) };
    case 'rt_hold_refused_plan':
      return {
        ...rest,
        page: downgraded,
        holding: firstInRun,
        holdRefused: holdRefusal('plan_required', firstInRun),
      };
    case 'rt_hold_gone':
      return {
        ...rest,
        page: { ...on, run: on.run.filter((one) => one.id !== firstInRun.id) },
        holding: firstInRun,
        holdRefused: holdRefusal('not_in_next_run', firstInRun),
      };
    case 'loading':
    case 'failed':
      return { ...rest, load: state, page: OFF_PAGE };
    default:
      return { ...rest, page: OFF_PAGE };
  }
}
