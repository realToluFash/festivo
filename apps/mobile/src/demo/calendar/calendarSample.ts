import {
  WEDDING as ADAEZE_AND_TUNDE,
  type Booking,
  ENGAGEMENT,
  GALA,
  IRETI as IRETI_AT_40,
  MATEO,
  NGOZI,
  PARTY as YEAR_END,
  REUNION,
  SIMI,
  placeOf,
} from '../bookings.ts';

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

function booking(booked: Booking, colour: string, kept: CalEvent['kept'] = 'live'): CalEvent {
  const { id, name, startsAt, endsAt } = booked;

  return { id, name, colour, startsAt, endsAt, place: placeOf(booked), kept, zone: LONDON };
}

const FARIDA = 'Farida & Ekene’s wedding';
const IFEOMA_AT_50: Booking = {
  id: 'evt-ifeoma',
  name: 'Ifeoma at 50',
  startsAt: '2026-10-31T19:30:00Z',
  endsAt: '2026-11-02T12:00:00Z',
  venue: 'Marlowe Hall',
  city: 'London',
};
const AT_COURT: Booking = {
  id: 'evt-farida-court',
  name: FARIDA,
  startsAt: '2026-11-28T11:00:00Z',
  endsAt: '2026-11-28T16:00:00Z',
  venue: 'Tamarind Court',
  city: 'London',
};
const AT_HALL: Booking = {
  id: 'evt-farida-hall',
  name: FARIDA,
  startsAt: '2026-11-28T15:00:00Z',
  endsAt: '2026-11-28T23:00:00Z',
  venue: 'Fenwood Hall',
  city: 'London',
};
const WURAOLA_AT_30: Booking = {
  id: 'evt-wuraola',
  name: 'Wuraola at 30',
  startsAt: '2026-11-28T13:00:00Z',
  endsAt: '2026-11-28T18:00:00Z',
  venue: null,
  city: null,
};

export const IRETI = booking(IRETI_AT_40, GREEN);
export const WEDDING = booking(ADAEZE_AND_TUNDE, VIOLET);
export const PARTY = booking(YEAR_END, BLUE);
const DRAFT = booking(ENGAGEMENT, AMBER, 'draft');
const IFEOMA = booking(IFEOMA_AT_50, GREEN);
const FARIDA_COURT = booking(AT_COURT, ROSE);
const FARIDA_HALL = booking(AT_HALL, ROSE);
const WURAOLA = booking(WURAOLA_AT_30, AMBER);
const PAST = [
  booking(SIMI, ROSE),
  booking(GALA, BLUE),
  booking(REUNION, AMBER, 'calledOff'),
  booking(MATEO, GREEN),
  booking(NGOZI, VIOLET),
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
