export const LONDON = 'Europe/London';
export const NEW_YORK = 'America/New_York';
export const LAGOS = 'Africa/Lagos';

export interface CalEvent {
  id: string;
  name: string;
  place: string | null;
  colour: string;
  startsAt: string;
  endsAt: string;
  zone: string;
  /** What somebody has set. Under way and finished come from the clock. */
  kept: 'live' | 'draft' | 'paused' | 'calledOff';
}

export interface Milestone {
  id: string;
  title: string;
  event: CalEvent;
  day: string;
  /** Null where it is due by its day, whatever the hour. */
  at: string | null;
  owner: 'you' | 'automatic' | 'event';
}

export interface Meeting {
  id: string;
  client: string;
  startsAt: string;
  zone: string;
  /** The state of the enquiries' demo that holds it. */
  opens: 'one' | 'oneNextMonth' | 'oneEarly';
}

/** What the reader can read in one organisation. */
export interface Diary {
  events: readonly CalEvent[];
  milestones: readonly Milestone[];
  meetings: readonly Meeting[];
}

const GREEN = '#0A7F5E';
const VIOLET = '#5A3DF0';
const BLUE = '#1B3FB5';
const AMBER = '#C2500C';
const ROSE = '#A31C55';

function booking(
  id: string,
  name: string,
  colour: string,
  [startsAt, endsAt]: readonly [string, string],
  place: string | null,
  kept: CalEvent['kept'] = 'live',
): CalEvent {
  return { id, name, colour, startsAt, endsAt, place, kept, zone: LONDON };
}

export const IRETI = booking(
  'evt-ireti-2',
  'Ireti at 40',
  GREEN,
  ['2026-10-30T19:00:00Z', '2026-10-31T01:00:00Z'],
  'Calloway House, London',
);
export const WEDDING = booking(
  'evt-wed-4',
  'Adaeze & Tunde’s wedding',
  VIOLET,
  ['2026-11-05T17:00:00Z', '2026-11-07T15:00:00Z'],
  'The Ashcombe Rooms, London',
);
export const PARTY = booking(
  'evt-party-2',
  'Ire Events end-of-year party',
  BLUE,
  ['2026-11-28T18:30:00Z', '2026-11-28T23:30:00Z'],
  'Villa Lucia, London',
);
const DRAFT = booking(
  'evt-draft-4',
  'Bisi & Kola’s engagement',
  AMBER,
  ['2027-01-09T16:00:00Z', '2027-01-09T22:00:00Z'],
  null,
  'draft',
);
const IFEOMA = booking(
  'evt-ifeoma',
  'Ifeoma at 50',
  GREEN,
  ['2026-10-31T19:30:00Z', '2026-11-02T12:00:00Z'],
  'Marlowe Hall, London',
);
const FARIDA = 'Farida & Ekene’s wedding';
const FARIDA_COURT = booking(
  'evt-farida-court',
  FARIDA,
  ROSE,
  ['2026-11-28T11:00:00Z', '2026-11-28T16:00:00Z'],
  'Tamarind Court, London',
);
const FARIDA_HALL = booking(
  'evt-farida-hall',
  FARIDA,
  ROSE,
  ['2026-11-28T15:00:00Z', '2026-11-28T23:00:00Z'],
  'Fenwood Hall, London',
);
const WURAOLA = booking(
  'evt-wuraola',
  'Wuraola at 30',
  AMBER,
  ['2026-11-28T13:00:00Z', '2026-11-28T18:00:00Z'],
  null,
);
const PAST = [
  booking(
    'evt-simi',
    'Baby shower for Simi',
    ROSE,
    ['2026-09-05T13:00:00Z', '2026-09-05T17:00:00Z'],
    'The Glasshouse at Linden Park, London',
  ),
  booking(
    'evt-halden',
    'Halden Bank autumn gala',
    BLUE,
    ['2026-09-18T18:00:00Z', '2026-09-18T22:30:00Z'],
    'Marlowe Hall, London',
  ),
  booking(
    'evt-okonkwo',
    'Okonkwo family reunion',
    AMBER,
    ['2026-09-25T15:00:00Z', '2026-09-27T14:00:00Z'],
    'Calloway House, London',
    'calledOff',
  ),
  booking(
    'evt-lucia',
    'Lucia & Mateo’s engagement',
    GREEN,
    ['2026-09-26T17:00:00Z', '2026-09-26T22:00:00Z'],
    'Villa Lucia, London',
  ),
  booking(
    'evt-ngozi',
    'Ngozi & Emeka’s wedding',
    VIOLET,
    ['2026-10-10T13:00:00Z', '2026-10-10T22:30:00Z'],
    'The Ashcombe Rooms, London',
  ),
];

const KITCHEN = 'Give final numbers to the kitchen';
const SHARE = 'Share tables';
const RUN = 'Run of show begins';

function due(
  day: string,
  title: string,
  event: CalEvent,
  owner: Milestone['owner'],
  clock?: string,
): Milestone {
  return {
    id: `${event.id}.${day}.${title}`,
    day,
    title,
    event,
    owner,
    at: clock == null ? null : `${day}T${clock}:00Z`,
  };
}

const MILESTONES: readonly Milestone[] = [
  due('2026-10-22', KITCHEN, IRETI, 'you'),
  due('2026-10-24', 'Picks close', WEDDING, 'automatic'),
  due('2026-10-24', SHARE, IRETI, 'you'),
  due('2026-10-26', 'Replies close', WEDDING, 'automatic'),
  due('2026-11-02', KITCHEN, WEDDING, 'you'),
  due('2026-11-05', RUN, WEDDING, 'event', '18:00'),
  due('2026-11-05', 'Fireworks', WEDDING, 'event', '22:15'),
  due('2026-11-06', RUN, WEDDING, 'event', '13:00'),
  due('2026-11-10', 'Picks close', PARTY, 'automatic'),
  due('2026-11-13', 'Replies close', PARTY, 'automatic'),
  due('2026-11-21', KITCHEN, PARTY, 'you'),
];

const EVENTS: readonly CalEvent[] = [IRETI, WEDDING, PARTY, DRAFT];

const without = (...gone: readonly (readonly [string, CalEvent])[]) =>
  MILESTONES.filter(
    ({ title, event }) => !gone.some(([one, whose]) => one === title && whose === event),
  );

export const USUAL: Diary = { events: EVENTS, milestones: MILESTONES, meetings: [] };

export const WITH_PAST: Diary = { ...USUAL, events: [...PAST, ...EVENTS] };

/** Ireti's tables were shared on the day they were due. */
export const TABLES_SHARED: Diary = { ...USUAL, milestones: without([SHARE, IRETI]) };

export const NOTHING_LATE: Diary = {
  ...USUAL,
  milestones: without([SHARE, IRETI], [KITCHEN, IRETI]),
};

const MORENIKE: Meeting = {
  id: 'con-morenike',
  client: 'Morenike Oyelaran',
  startsAt: '2026-11-02T10:00:00Z',
  zone: LONDON,
  opens: 'oneEarly',
};

/** A second booking on the day Ireti at 40 ends, across a week's break and a month's edge. */
export const SECOND_BOOKING: Diary = {
  events: [IRETI, IFEOMA, WEDDING, PARTY, DRAFT],
  milestones: [
    ...MILESTONES,
    due('2026-10-31', RUN, IFEOMA, 'event', '20:00'),
    due('2026-11-02', RUN, IFEOMA, 'event', '09:30'),
  ],
  meetings: [MORENIKE],
};

const HELD_IFEOMA: CalEvent = { ...IFEOMA, kept: 'paused' };

export const ONE_PAUSED: Diary = {
  ...SECOND_BOOKING,
  events: SECOND_BOOKING.events.map((event) => (event === IFEOMA ? HELD_IFEOMA : event)),
  milestones: SECOND_BOOKING.milestones.map((one) =>
    one.event === IFEOMA ? { ...one, event: HELD_IFEOMA } : one,
  ),
};

/** Four bookings on one Saturday: two of one name, one of them with no venue. */
export const BUSY: Diary = {
  events: [IRETI, WEDDING, FARIDA_COURT, WURAOLA, FARIDA_HALL, PARTY, DRAFT],
  milestones: [
    ...MILESTONES,
    due('2026-11-21', KITCHEN, FARIDA_COURT, 'you'),
    due('2026-11-21', KITCHEN, FARIDA_HALL, 'you'),
  ],
  meetings: [],
};

export const NOTHING: Diary = { events: [], milestones: [], meetings: [] };

const chinedu = (startsAt: string, opens: Meeting['opens']): Diary => ({
  ...NOTHING,
  meetings: [{ id: 'con-chinedu', client: 'Chinedu Eze', startsAt, zone: LONDON, opens }],
});

export const ONE_MEETING = chinedu('2026-11-19T14:30:00Z', 'one');
export const MEETING_NEXT_MONTH = chinedu('2026-12-09T11:00:00Z', 'oneNextMonth');
export const WITH_MEETINGS: Diary = { ...USUAL, meetings: [MORENIKE] };
