/** sc-3930: a plan's hard limit, or the ceiling, refused where the work is made, as LimitReached.dc.html draws it. */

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

export type Ask =
  { now: 'ready' } | { now: 'sending' } | { now: 'notSent' } | { now: 'sent'; owners: Owners };

export const ORGANISATION = 'Ìrè Events';
export const PLAN = 'Free';
export const CEILING = 10_000;

export const SAMPLE = {
  live: { used: 2, allowed: 2 },
  /** Among the events the limit counts, the one whose end comes first, in its own time zone. */
  firstToEnd: { name: 'Summer gala', endsAt: '2026-12-12T23:00:00Z', timeZone: 'Europe/London' },
  guestAdded: { on: 100, allowed: 100 },
  guestImport: { on: 62, allowed: 100, inFile: 50 },
  seats: { used: 3, allowed: 3 },
  ceilingGuest: { on: CEILING },
  ceilingImport: { on: 9_820, inFile: 420 },
} as const;

/** sc-169213: Soirely support has raised a limit above the plan's own value (sc-147454), so the value in force is the override's. */
export const RAISED = {
  live: { used: 4, allowed: 4 },
  guestAdded: { on: 150, allowed: 150 },
  guestImport: { on: 112, allowed: 150, inFile: 50 },
  seats: { used: 5, allowed: 5 },
  /** The moment the override ends; the refusal names its last minute in the reader's zone, as the start email does. */
  endsAt: '2026-12-19T00:00:00Z',
  timeZone: 'Europe/London',
} as const;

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
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
    timeZoneName: 'short',
  }).formatToParts(last);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((one) => one.type === type)?.value ?? '';

  return `${date} at ${part('hour')}:${part('minute')} ${part('timeZoneName')}`;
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
    `This lasts until ${until}. After that, your ${plan} plan allows ${figure(planAllows)}.`,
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
  enterpriseLive: 'Enterprise has no limit on live events.',
  enterprisePeople: 'Enterprise has no limit on people per event.',
  enterpriseSeats: 'Enterprise has no limit on team seats.',
  changePlan: 'Change plan',
  askOwner: 'Ask an owner',
  sent: {
    one: 'The owner has been sent the link to Compare plans.',
    several: 'The owners have been sent the link to Compare plans.',
  },
  notSent: 'Not sent. Try again in a moment.',
  inApp: 'The plan cannot be changed in the app.',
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
  /** While support's raise is in force: how long it lasts and what the plan allows after it. */
  raised: string | null;
  safe: string;
  ways: readonly Way[];
  plan: { enterprise: string | null } | null;
  /** Ask an owner whatever the role: an invitee holds no permission yet. */
  asksAlways: boolean;
  back: string;
}

/** Raised only where the override's value is in force; under the ceiling or on an accept nothing names a count of the plan's. */
export function refusalOf(limit: Limit, raised = false): Refusal {
  const tail = raised ? LW.ofSupport : LW.ofPlan(PLAN);
  const live = raised ? RAISED.live : SAMPLE.live;
  const guestAdded = raised ? RAISED.guestAdded : SAMPLE.guestAdded;
  const guestImport = raised ? RAISED.guestImport : SAMPLE.guestImport;
  const seats = raised ? RAISED.seats : SAMPLE.seats;
  const until = (planAllows: number) =>
    raised ? LW.raisedUntil(untilOf(RAISED.endsAt, RAISED.timeZone), PLAN, planAllows) : null;

  switch (limit) {
    case 'liveEvents':
      return {
        title: raised ? LW.raisedLiveTitle(live.allowed) : LW.liveTitle(live.allowed),
        line: null,
        raised: until(SAMPLE.live.allowed),
        figure: LW.liveFigure(live.used, live.allowed, tail),
        safe: LW.liveKept,
        ways: ['goLive'],
        plan: { enterprise: LW.enterpriseLive },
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
        safe: LW.formKept,
        ways: ['removeGuest'],
        plan: { enterprise: LW.enterprisePeople },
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
        safe: LW.fileKept,
        ways: ['removeGuest'],
        plan: { enterprise: LW.enterprisePeople },
        asksAlways: false,
        back: LW.back.guestImport,
      };
    case 'seatInvite':
      return {
        title: raised ? LW.raisedSeatsTitle(seats.allowed) : LW.seatsTitle(seats.allowed),
        line: null,
        raised: until(SAMPLE.seats.allowed),
        figure: LW.seatsFigure(seats.used, seats.allowed, tail),
        safe: LW.inviteKept,
        ways: ['withdraw', 'removeMember'],
        plan: { enterprise: LW.enterpriseSeats },
        asksAlways: false,
        back: LW.back.seatInvite,
      };
    case 'seatAccept':
      return {
        title: LW.acceptTitle(ORGANISATION),
        line: null,
        raised: null,
        figure: null,
        safe: LW.acceptKept,
        ways: [],
        plan: { enterprise: null },
        asksAlways: true,
        back: LW.back.seatAccept,
      };
    case 'ceilingGuest':
      return {
        title: LW.ceilingTitle(CEILING),
        line: LW.guestFull(SAMPLE.ceilingGuest.on),
        raised: null,
        figure: LW.ceilingFigure(SAMPLE.ceilingGuest.on, CEILING),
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

/** The answer the demo plays: offline goes Not sent; otherwise the link goes to the sample's owners, never named. */
export function answerOf(offline: boolean, owners: Owners): Ask {
  return offline ? { now: 'notSent' } : { now: 'sent', owners };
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

export interface LimitState {
  limit: Limit;
  role: Role;
  ask: Ask;
  /** Soirely support's override is in force for this limit (sc-169213). */
  raised?: boolean;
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
  liveRaised: { limit: 'liveEvents', role: 'manage', ask: { now: 'ready' }, raised: true },
  guestRaised: { limit: 'guestAdded', role: 'other', ask: { now: 'ready' }, raised: true },
  importRaised: { limit: 'guestImport', role: 'manage', ask: { now: 'ready' }, raised: true },
  inviteRaised: { limit: 'seatInvite', role: 'other', ask: { now: 'ready' }, raised: true },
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
      at('guestRaised', 'People per event raised to 150, a guest added, anyone else'),
      at('importRaised', 'People per event raised to 150, an import, billing.manage'),
      at('inviteRaised', 'Team seats raised to 5, an invitation sent, anyone else'),
    ],
  },
];
