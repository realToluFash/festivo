import { shortTimeZoneName } from '@soirely/domain';
/** sc-3930: a plan's hard limit, or the ceiling, refused where the work is made, as LimitReached.dc.html draws it. */

import { askLiftsAt, liftsAtWords } from './askLimited.ts';
import { writtenTime } from './clock.ts';
import { CEILING } from './eventCeiling.ts';
import { type Lifter, type OrgPlan, PLAN_NAME, allowsOn, liftLine, lifterOf } from './planLift.ts';

export const LIMITS = [
  'liveEvents',
  'guestAdded',
  'guestImport',
  'seatInvite',
  'seatAccept',
  'ceilingGuest',
  'ceilingImport',
] as const;

export type Limit = (typeof LIMITS)[number];

export type Role = 'manage' | 'other';

export type Owners = 'one' | 'several';

/** Not sent carries the minute a 429 named, when its Retry-After could say one (sc-171229). */
export type Ask =
  | { now: 'ready' }
  | { now: 'sending' }
  | { now: 'notSent'; liftsAt?: number }
  | { now: 'sent'; owners: Owners };

export const ORGANISATION = 'Ìrè Events';
export const PLAN = 'Free';

export interface FirstToEnd {
  name: string;
  endsAt: string;
  timeZone: string;
}

export const SAMPLE = {
  live: { used: 2, allowed: 2 },
  firstToEnd: { name: 'Summer gala', endsAt: '2026-12-12T23:00:00Z', timeZone: 'Europe/London' },
  guestAdded: { on: 100, allowed: 100 },
  guestImport: { on: 62, allowed: 100, inFile: 50 },
  seats: { used: 3, allowed: 3 },
  ceilingGuest: { on: CEILING },
  ceilingImport: { on: 9_820, inFile: 420 },
} as const;

export const RAISED = {
  live: { used: 4, allowed: 4 },
  guestAdded: { on: 150, allowed: 150 },
  guestImport: { on: 112, allowed: 150, inFile: 50 },
  seats: { used: 5, allowed: 5 },
  /** The moment the override ends; the refusal names its last minute in the reader's zone, as the start email does. */
  endsAt: '2026-12-19T00:00:00Z',
  timeZone: 'Europe/London',
  /** A first event to end that outlasts the override: by its end the plan's 2 apply again. */
  outlasted: { name: 'Winter ball', endsAt: '2026-12-20T22:00:00Z', timeZone: 'Europe/London' },
} as const;

export type Override = 'none' | 'raised' | 'ended';

export function liveUsedOf(override: Override): number {
  return override === 'none' ? SAMPLE.live.used : RAISED.live.used;
}

export function liveAllowedAt(at: string, override: Override): number {
  return override === 'raised' && Date.parse(at) < Date.parse(RAISED.endsAt)
    ? RAISED.live.allowed
    : SAMPLE.live.allowed;
}

/** sc-169213, Decided 14 Dec: the go-live line names the first event to end only when its end leaves room under the limit then in force. */
export function goLiveOf(first: FirstToEnd, used: number, override: Override): FirstToEnd | null {
  return used - 1 < liveAllowedAt(first.endsAt, override) ? first : null;
}

const NUMBER = new Intl.NumberFormat('en-GB');

export function figure(count: number): string {
  return NUMBER.format(count);
}

const one = (count: number, single: string, many: string): string => (count === 1 ? single : many);

export function endOf(endsAt: string, timeZone: string): { date: string; time: string } {
  const at = new Date(endsAt);
  const date = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(at);
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(at);

  return { date, time };
}

/** The override's end as its start email writes it (`time.dateAt`): "Friday 18 Dec at 23:59 GMT". */
export function untilOf(endsAt: string, timeZone: string): string {
  const last = new Date(new Date(endsAt).getTime() - 60_000);
  const date = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(last);

  return `${date} at ${writtenTime(last, 'en-GB', timeZone)} ${shortTimeZoneName(last, timeZone)}`;
}

/** The board's English, from The refusal and its dated sections. Lines no AC words are the drawing's, for [en]. */
export const LW = {
  liveTitle: (count: number) =>
    one(
      count,
      `Your plan allows ${figure(count)} live event at once`,
      `Your plan allows ${figure(count)} live events at once`,
    ),
  peopleTitle: (count: number) =>
    one(
      count,
      `Your plan allows ${figure(count)} person per event`,
      `Your plan allows ${figure(count)} people per event`,
    ),
  seatsTitle: (count: number) =>
    one(
      count,
      `Your plan allows ${figure(count)} team seat`,
      `Your plan allows ${figure(count)} team seats`,
    ),
  raisedLiveTitle: (count: number) =>
    one(
      count,
      `Soirely support raised your limit to ${figure(count)} live event at once`,
      `Soirely support raised your limit to ${figure(count)} live events at once`,
    ),
  raisedPeopleTitle: (count: number) =>
    one(
      count,
      `Soirely support raised your limit to ${figure(count)} person per event`,
      `Soirely support raised your limit to ${figure(count)} people per event`,
    ),
  raisedSeatsTitle: (count: number) =>
    one(
      count,
      `Soirely support raised your limit to ${figure(count)} team seat`,
      `Soirely support raised your limit to ${figure(count)} team seats`,
    ),
  raisedUntil: (until: string, plan: string, planAllows: number) =>
    `The raised limit lasts until ${until}. After that, your ${plan} plan allows ${figure(planAllows)}.`,
  ofPlan: (plan: string) => `${plan} plan`,
  ofSupport: 'raised by Soirely support',
  acceptTitle: (organisation: string) => `Every team seat at ${organisation} is in use`,
  ceilingTitle: (ceiling: number) => `An event can have up to ${figure(ceiling)} people`,
  liveFigure: (used: number, allowed: number, source: string) =>
    `${figure(used)} of ${figure(allowed)} live events · ${source}`,
  peopleFigure: (on: number, allowed: number, source: string) =>
    `${figure(on)} of ${figure(allowed)} people · companions count as people · ${source}`,
  importFigure: (on: number, allowed: number, source: string) =>
    `${figure(on)} of ${figure(allowed)} people · companions in the file count as people · ${source}`,
  seatsFigure: (used: number, allowed: number, source: string) =>
    `${figure(used)} of ${figure(allowed)} team seats · ${source}`,
  ceilingFigure: (on: number, ceiling: number) =>
    `${figure(on)} of ${figure(ceiling)} people · companions count as people`,
  ceilingImportFigure: (on: number, ceiling: number) =>
    `${figure(on)} of ${figure(ceiling)} people · companions in the file count as people`,
  guestFull: (on: number) => `This event already has ${figure(on)} people.`,
  importOver: (inFile: number, room: number) =>
    `Nothing was imported. The file has ${figure(inFile)} people, and this event has room for ${figure(room)} more.`,
  liveKept: 'Kept as a draft, with everything you entered.',
  formKept: 'The form is kept as you left it.',
  fileKept: 'The file is kept as it was. Nothing is lost.',
  inviteKept: 'The invitation is kept as you wrote it.',
  acceptKept: 'Your invitation stays open. Nothing is lost.',
  goLive: (event: string, date: string, time: string) =>
    `Another event can go live when ${event} ends, on ${date} at ${time}.`,
  removeGuest: 'Remove a guest',
  removeGuestLine: 'Each guest removed, with their companion places, makes room.',
  toGuestList: 'Go to the guest list',
  withdraw: 'Withdraw an invitation',
  withdrawLine: 'An invitation not yet accepted holds a seat.',
  removeMember: 'Remove a member',
  removeMemberLine: 'A member removed frees their seat.',
  changePlan: 'Change plan',
  askOwner: 'Ask an owner',
  sent: {
    one: 'The owner has been sent the link to Compare plans.',
    several: 'The owners have been sent the link to Compare plans.',
  },
  notSent: 'Not sent. Try again in a moment.',
  limited: (time: string) => `Not sent. Try again at ${time}.`,
  inApp: 'The plan cannot be changed in the app.',
  /** Compare plans' own words in the cutoff (sc-181853, planAndBilling.compare.renewingLine). */
  renewing:
    'Your renewal is being processed. You can change plans once renewal finishes and your subscription is active.',
  /** Plan and billing's scheduled line (planAndBilling.…moving), and its page, where Keep sits. */
  moving: (date: string) => `Moving to Free on ${date}.`,
  toBilling: 'Plan and billing',
  back: {
    liveEvents: 'Back to the draft',
    guestAdded: 'Back to the form',
    guestImport: 'Back to the import',
    seatInvite: 'Back to the invitation',
    seatAccept: 'Not now',
    ceilingGuest: 'Back to the form',
    ceilingImport: 'Back to the import',
  } satisfies Record<Limit, string>,
} as const;

export type Way = 'goLive' | 'removeGuest' | 'withdraw' | 'removeMember';

export interface Refusal {
  title: string;
  line: string | null;
  figure: string | null;
  raised: string | null;
  /** The event the go-live line names, or null when its end leaves no room and the line is left out. */
  firstToEnd: FirstToEnd | null;
  safe: string;
  ways: readonly Way[];
  /** The lowest plan that lifts it (sc-181860), and its line; a raised limit and an accept name no line. */
  plan: { lifter: Lifter | null; line: string | null } | null;
  /** Ask an owner whatever the role: an invitee holds no permission yet. */
  asksAlways: boolean;
  back: string;
}

/** Raised only where the override's value is in force; under the ceiling or on an accept nothing names a count of the plan's. */
export function refusalOf(
  limit: Limit,
  override: Override = 'none',
  first: FirstToEnd = SAMPLE.firstToEnd,
  on: OrgPlan = 'free',
): Refusal {
  const raised = override === 'raised';
  const tail = raised ? LW.ofSupport : LW.ofPlan(PLAN_NAME[on]);
  const atPlan = (kind: 'live' | 'seats') => allowsOn(kind, on) ?? 0;
  const live =
    on === 'free'
      ? { used: liveUsedOf(override), allowed: raised ? RAISED.live.allowed : SAMPLE.live.allowed }
      : { used: atPlan('live'), allowed: atPlan('live') };
  const firstToEnd = goLiveOf(first, live.used, override);
  const guestAdded = raised ? RAISED.guestAdded : SAMPLE.guestAdded;
  const guestImport = raised ? RAISED.guestImport : SAMPLE.guestImport;
  const seats = raised
    ? RAISED.seats
    : on === 'free'
      ? SAMPLE.seats
      : { used: atPlan('seats'), allowed: atPlan('seats') };
  const lift = (kind: 'live' | 'people' | 'seats', needed: number) => {
    const lifter = lifterOf(kind, on, needed);
    return { lifter, line: raised ? null : liftLine(kind, lifter) };
  };
  const until = (planAllows: number) =>
    raised ? LW.raisedUntil(untilOf(RAISED.endsAt, RAISED.timeZone), PLAN, planAllows) : null;

  switch (limit) {
    case 'liveEvents':
      return {
        title: raised ? LW.raisedLiveTitle(live.allowed) : LW.liveTitle(live.allowed),
        line: null,
        raised: until(SAMPLE.live.allowed),
        figure: LW.liveFigure(live.used, live.allowed, tail),
        firstToEnd,
        safe: LW.liveKept,
        ways: firstToEnd == null ? [] : ['goLive'],
        plan: lift('live', live.used + 1),
        asksAlways: false,
        back: LW.back.liveEvents,
      };
    case 'guestAdded':
      return {
        title: raised
          ? LW.raisedPeopleTitle(guestAdded.allowed)
          : LW.peopleTitle(guestAdded.allowed),
        line: LW.guestFull(guestAdded.on),
        raised: until(SAMPLE.guestAdded.allowed),
        figure: LW.peopleFigure(guestAdded.on, guestAdded.allowed, tail),
        firstToEnd: null,
        safe: LW.formKept,
        ways: ['removeGuest'],
        plan: lift('people', guestAdded.on + 1),
        asksAlways: false,
        back: LW.back.guestAdded,
      };
    case 'guestImport':
      return {
        title: raised
          ? LW.raisedPeopleTitle(guestImport.allowed)
          : LW.peopleTitle(guestImport.allowed),
        line: LW.importOver(guestImport.inFile, guestImport.allowed - guestImport.on),
        raised: until(SAMPLE.guestImport.allowed),
        figure: LW.importFigure(guestImport.on, guestImport.allowed, tail),
        firstToEnd: null,
        safe: LW.fileKept,
        ways: ['removeGuest'],
        plan: lift('people', guestImport.on + guestImport.inFile),
        asksAlways: false,
        back: LW.back.guestImport,
      };
    case 'seatInvite':
      return {
        title: raised ? LW.raisedSeatsTitle(seats.allowed) : LW.seatsTitle(seats.allowed),
        line: null,
        raised: until(SAMPLE.seats.allowed),
        figure: LW.seatsFigure(seats.used, seats.allowed, tail),
        firstToEnd: null,
        safe: LW.inviteKept,
        ways: ['withdraw', 'removeMember'],
        plan: lift('seats', seats.used + 1),
        asksAlways: false,
        back: LW.back.seatInvite,
      };
    case 'seatAccept':
      return {
        title: LW.acceptTitle(ORGANISATION),
        line: null,
        raised: null,
        figure: null,
        firstToEnd: null,
        safe: LW.acceptKept,
        ways: [],
        plan: { lifter: null, line: null },
        asksAlways: true,
        back: LW.back.seatAccept,
      };
    case 'ceilingGuest':
      return {
        title: LW.ceilingTitle(CEILING),
        line: LW.guestFull(SAMPLE.ceilingGuest.on),
        raised: null,
        figure: LW.ceilingFigure(SAMPLE.ceilingGuest.on, CEILING),
        firstToEnd: null,
        safe: LW.formKept,
        ways: ['removeGuest'],
        plan: null,
        asksAlways: false,
        back: LW.back.ceilingGuest,
      };
    case 'ceilingImport':
      return {
        title: LW.ceilingTitle(CEILING),
        line: LW.importOver(SAMPLE.ceilingImport.inFile, CEILING - SAMPLE.ceilingImport.on),
        raised: null,
        figure: LW.ceilingImportFigure(SAMPLE.ceilingImport.on, CEILING),
        firstToEnd: null,
        safe: LW.fileKept,
        ways: ['removeGuest'],
        plan: null,
        asksAlways: false,
        back: LW.back.ceilingImport,
      };
  }
}

export function planWayOf(refusal: Refusal, role: Role): 'change' | 'ask' | null {
  if (refusal.plan == null) return null;
  if (refusal.asksAlways) return 'ask';
  return role === 'manage' ? 'change' : 'ask';
}

/** A press sends only from Ask an owner as it stands or after Not sent; a second press while sending sends nothing. */
export function mayAsk(ask: Ask): boolean {
  return ask.now === 'ready' || ask.now === 'notSent';
}

/** The answer the demo plays: offline goes Not sent; past the hourly limit, Not sent with the 429's minute; otherwise the link goes to the sample's owners, never named. */
export function answerOf(
  offline: boolean,
  owners: Owners,
  retryAfter: string | null = null,
  now = Date.now(),
): Ask {
  if (offline) return { now: 'notSent' };
  if (retryAfter == null) return { now: 'sent', owners };
  const liftsAt = askLiftsAt(retryAfter, now);

  return liftsAt == null ? { now: 'notSent' } : { now: 'notSent', liftsAt };
}

/** The alert's line: the minute when a 429 named one, otherwise in a moment. */
export function notSentLine(ask: Ask): string | null {
  if (ask.now !== 'notSent') return null;

  return ask.liftsAt == null ? LW.notSent : LW.limited(liftsAtWords(ask.liftsAt));
}

export function refusedOn(limit: Limit): string {
  switch (limit) {
    case 'liveEvents':
      return 'Event view · Make live';
    case 'guestAdded':
    case 'ceilingGuest':
      return 'Guests · Add guest';
    case 'guestImport':
    case 'ceilingImport':
      return 'Guests · Import';
    case 'seatInvite':
      return 'Members · Invite';
    case 'seatAccept':
      return `Join ${ORGANISATION}`;
  }
}

/** Where the shared billing rules withhold a paid-plan move (sc-181853): the renewal cutoff, or a cancellation to Free already scheduled. */
export type Withheld = 'renewing' | 'cancelling';

/** The sample's period end, when a scheduled cancellation takes the organisation to Free. */
export const CANCELS_ON = '2027-01-08';

export function cancelsOnText(day = CANCELS_ON): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/** A scheduled cancellation wins over the cutoff, as Plan and billing shows its scheduled status in both. */
export function withheldLine(withheld: Withheld): string {
  return withheld === 'cancelling' ? LW.moving(cancelsOnText()) : LW.renewing;
}

export interface LimitState {
  limit: Limit;
  role: Role;
  ask: Ask;
  override?: Override;
  firstToEnd?: FirstToEnd;
  /** The server stand-in starts past the hourly limit (sc-171229). */
  limited?: boolean;
  /** The organisation's plan (sc-181860); Free when unset. */
  on?: OrgPlan;
  /** False where the organisation's country is `sold: false` in countries.yaml. */
  sold?: boolean;
  /** The move up withheld by the billing rules (sc-181860, dev4's #186297). */
  withheld?: Withheld;
}

const STATES = {
  liveManage: { limit: 'liveEvents', role: 'manage', ask: { now: 'ready' } },
  liveOther: { limit: 'liveEvents', role: 'other', ask: { now: 'ready' } },
  liveSending: { limit: 'liveEvents', role: 'other', ask: { now: 'sending' } },
  liveSentOne: { limit: 'liveEvents', role: 'other', ask: { now: 'sent', owners: 'one' } },
  liveSentSeveral: {
    limit: 'liveEvents',
    role: 'other',
    ask: { now: 'sent', owners: 'several' },
  },
  liveNotSent: { limit: 'liveEvents', role: 'other', ask: { now: 'notSent' } },
  liveLimited: { limit: 'liveEvents', role: 'other', ask: { now: 'notSent' }, limited: true },
  guestManage: { limit: 'guestAdded', role: 'manage', ask: { now: 'ready' } },
  guestOther: { limit: 'guestAdded', role: 'other', ask: { now: 'ready' } },
  importManage: { limit: 'guestImport', role: 'manage', ask: { now: 'ready' } },
  importOther: { limit: 'guestImport', role: 'other', ask: { now: 'ready' } },
  inviteManage: { limit: 'seatInvite', role: 'manage', ask: { now: 'ready' } },
  inviteOther: { limit: 'seatInvite', role: 'other', ask: { now: 'ready' } },
  accept: { limit: 'seatAccept', role: 'other', ask: { now: 'ready' } },
  acceptSent: { limit: 'seatAccept', role: 'other', ask: { now: 'sent', owners: 'several' } },
  ceilingGuest: { limit: 'ceilingGuest', role: 'manage', ask: { now: 'ready' } },
  ceilingImport: { limit: 'ceilingImport', role: 'other', ask: { now: 'ready' } },
  liveRaised: { limit: 'liveEvents', role: 'manage', ask: { now: 'ready' }, override: 'raised' },
  liveRaisedOutlasts: {
    limit: 'liveEvents',
    role: 'manage',
    ask: { now: 'ready' },
    override: 'raised',
    firstToEnd: RAISED.outlasted,
  },
  liveRaiseEnded: { limit: 'liveEvents', role: 'other', ask: { now: 'ready' }, override: 'ended' },
  guestRaised: { limit: 'guestAdded', role: 'other', ask: { now: 'ready' }, override: 'raised' },
  importRaised: { limit: 'guestImport', role: 'manage', ask: { now: 'ready' }, override: 'raised' },
  inviteRaised: { limit: 'seatInvite', role: 'other', ask: { now: 'ready' }, override: 'raised' },
  liveSolo: { limit: 'liveEvents', role: 'manage', ask: { now: 'ready' }, on: 'solo' },
  liveSoloOther: { limit: 'liveEvents', role: 'other', ask: { now: 'ready' }, on: 'solo' },
  liveAgency: { limit: 'liveEvents', role: 'manage', ask: { now: 'ready' }, on: 'agency' },
  inviteSolo: { limit: 'seatInvite', role: 'manage', ask: { now: 'ready' }, on: 'solo' },
  liveSoloRenewing: {
    limit: 'liveEvents',
    role: 'manage',
    ask: { now: 'ready' },
    on: 'solo',
    withheld: 'renewing',
  },
  liveSoloCancelling: {
    limit: 'liveEvents',
    role: 'manage',
    ask: { now: 'ready' },
    on: 'solo',
    withheld: 'cancelling',
  },
  inviteSoloRenewing: {
    limit: 'seatInvite',
    role: 'manage',
    ask: { now: 'ready' },
    on: 'solo',
    withheld: 'renewing',
  },
  inviteSoloCancelling: {
    limit: 'seatInvite',
    role: 'manage',
    ask: { now: 'ready' },
    on: 'solo',
    withheld: 'cancelling',
  },
  inviteAgency: { limit: 'seatInvite', role: 'manage', ask: { now: 'ready' }, on: 'agency' },
  liveNotSold: { limit: 'liveEvents', role: 'manage', ask: { now: 'ready' }, sold: false },
  inviteSoloNotSold: {
    limit: 'seatInvite',
    role: 'manage',
    ask: { now: 'ready' },
    on: 'solo',
    sold: false,
  },
} as const satisfies Record<string, LimitState>;

export type LimitStateName = keyof typeof STATES;

export function limitStateOf(name: string | null): LimitStateName {
  return name != null && name in STATES ? (name as LimitStateName) : 'liveManage';
}

export function limitState(name: LimitStateName): LimitState {
  return STATES[name];
}

const at = (state: LimitStateName, name: string) => ({
  to: `limit-reached?state=${state}`,
  name,
});

export const LIMIT_PAGES: readonly {
  name: string;
  states: readonly { to: string; name: string }[];
}[] = [
  {
    name: 'Live events at once, over Make live',
    states: [
      at('liveManage', 'billing.manage: Change plan'),
      at('liveOther', 'Anyone else: Ask an owner (Play: sending, then sent)'),
      at('liveSending', 'Ask an owner, sending'),
      at('liveSentOne', 'Ask an owner, sent to the one owner'),
      at('liveSentSeveral', 'Ask an owner, sent to the owners'),
      at('liveNotSent', 'Ask an owner, not sent'),
      at('liveLimited', 'Ask an owner, past the hourly limit: Try again at a minute'),
    ],
  },
  {
    name: 'People per event, over Guests',
    states: [
      at('guestManage', 'A guest added, billing.manage'),
      at('guestOther', 'A guest added, anyone else'),
      at('importManage', 'An import, billing.manage'),
      at('importOther', 'An import, anyone else'),
    ],
  },
  {
    name: 'Team seats, over Members and Join',
    states: [
      at('inviteManage', 'An invitation sent, billing.manage'),
      at('inviteOther', 'An invitation sent, anyone else'),
      at('accept', 'An invitation accepted: Ask an owner and Not now'),
      at('acceptSent', 'An invitation accepted, the owners sent the link'),
    ],
  },
  {
    name: 'The lowest plan that lifts it, on Solo and Agency, and where paid plans are not sold (sc-181860)',
    states: [
      at('liveManage', 'Free at 2 live events, billing.manage: Solo allows 10, Buy Solo'),
      at('guestManage', 'Free at 100 people: Solo allows 10,000, Buy Solo'),
      at('inviteManage', 'Free at 3 team seats: Agency allows 10, Buy Agency'),
      at('liveSolo', 'Solo at 10 live events, billing.manage: Agency allows 30, Move to Agency…'),
      at('liveSoloOther', 'Solo at 10 live events, anyone else: Agency named, Ask an owner'),
      at('inviteSolo', 'Solo at 3 team seats: Agency allows 10, Move to Agency…'),
      at('liveSoloRenewing', 'Solo at 10 live events, in the renewal cutoff: why, no button'),
      at('liveSoloCancelling', 'Solo at 10 live events, a cancellation scheduled: Moving to Free'),
      at('inviteSoloRenewing', 'Solo at 3 team seats, in the renewal cutoff: why, no button'),
      at('inviteSoloCancelling', 'Solo at 3 team seats, a cancellation scheduled: Moving to Free'),
      at('liveAgency', 'Agency at 30 live events: Enterprise, Change plan'),
      at('inviteAgency', 'Agency at 10 team seats: Enterprise, Change plan'),
      at('liveNotSold', 'Free, paid plans not sold here: Solo named, Talk to us'),
      at('inviteSoloNotSold', 'Solo, paid plans not sold here: Agency named, Talk to us'),
    ],
  },
  {
    name: 'The ceiling of 10,000 people, any plan and any role',
    states: [
      at('ceilingGuest', 'A guest added past the ceiling'),
      at('ceilingImport', 'An import past the ceiling'),
    ],
  },
  {
    name: 'Raised by Soirely support, until a date (sc-169213)',
    states: [
      at('liveRaised', 'Live events raised to 4, billing.manage: Change plan'),
      at(
        'liveRaisedOutlasts',
        'Live events raised to 4, the first to end outlasts the raise: no go-live line',
      ),
      at(
        'liveRaiseEnded',
        'The raise has ended with 4 live on the plan’s 2, anyone else: no go-live line',
      ),
      at('guestRaised', 'People per event raised to 150, a guest added, anyone else'),
      at('importRaised', 'People per event raised to 150, an import, billing.manage'),
      at('inviteRaised', 'Team seats raised to 5, an invitation sent, anyone else'),
    ],
  },
];
