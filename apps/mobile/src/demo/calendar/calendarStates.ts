import {
  BUSY,
  type Diary,
  LAGOS,
  LONDON,
  MEETING_NEXT_MONTH,
  NEW_YORK,
  NOTHING,
  NOTHING_LATE,
  ONE_MEETING,
  ONE_PAUSED,
  SECOND_BOOKING,
  TABLES_SHARED,
  USUAL,
  WITH_MEETINGS,
  WITH_PAST,
} from './calendarSample.ts';
import type { Show } from './dayRules.ts';

export type View = 'month' | 'agenda';
export type Answer = 'ready' | 'waits' | 'fails';

/** Where a visit starts. Everything after it is pressed. */
export interface Start {
  /** The moment the page opens, which then runs on. */
  now: string;
  reader: string;
  diary: Diary;
  view: View;
  show: Show;
  /** The day Month or Agenda opens at, where that is not today. */
  at: string | null;
  /** The day standing open. */
  open: string | null;
  menu: boolean;
  /** Whether the reader may create an event. */
  creates: boolean;
  calendar: Answer;
  link: Answer;
  subscribe: SubscribeAt | null;
}

export type SubscribeAt =
  'open' | 'copied' | 'refused' | 'noApp' | 'asked' | 'notReset' | 'renewed';

const TODAY = '2026-10-24T08:41:00Z';

const USUALLY: Start = {
  now: TODAY,
  reader: LONDON,
  diary: USUAL,
  view: 'month',
  show: 'all',
  at: null,
  open: null,
  menu: false,
  creates: true,
  calendar: 'ready',
  link: 'ready',
  subscribe: null,
};

const from = (start: Partial<Start>): Start => ({ ...USUALLY, ...start });
const agenda = (start: Partial<Start> = {}) => from({ view: 'agenda', ...start });
const needs = (start: Partial<Start> = {}) => from({ show: 'needs', ...start });
const link = (subscribe: SubscribeAt, answer: Answer = 'ready') =>
  from({ subscribe, link: answer });

const SHOWN = {
  month: from({}),
  day: from({ open: '2026-10-24' }),
  dayStarts: from({ open: '2026-11-05' }),
  agenda: agenda(),
  agendaNovember: agenda({ at: '2026-11-01' }),
  showMenu: from({ menu: true }),
  eventsOnly: from({ show: 'events', diary: WITH_PAST, at: '2026-09-01' }),
  eventsOnlyDay: from({ show: 'events', open: '2026-10-24' }),
  eventsOnlyPart: from({ show: 'events', open: '2026-11-05' }),
  needsMonth: needs(),
  needsAgenda: needs({ view: 'agenda' }),
  needsShared: needs({ view: 'agenda', now: '2026-10-25T09:41:00Z', diary: TABLES_SHARED }),
  needsNotShared: needs({ view: 'agenda', now: '2026-10-25T09:41:00Z' }),
  needsDay: needs({ open: '2026-10-30' }),
  needsDayPart: needs({ open: '2026-10-24' }),
  needsNothingLate: needs({ view: 'agenda', diary: NOTHING_LATE }),
  needsDecember: needs({ at: '2026-12-01' }),
  needsTwoKinds: needs({ diary: SECOND_BOOKING, open: '2026-10-31' }),
  needsBusy: needs({ view: 'agenda', diary: BUSY, at: '2026-11-01' }),
  november: from({ at: '2026-11-01' }),
  december: from({ at: '2026-12-01' }),
  loading: from({ calendar: 'waits' }),
  failed: from({ calendar: 'fails' }),
  none: from({ diary: NOTHING }),
  noneMember: from({ diary: NOTHING, creates: false }),
  subscribe: link('open'),
  subscribeCopied: link('copied'),
  subscribeRefused: link('refused'),
  subscribeNoApp: link('noApp'),
  subscribeLoading: link('open', 'waits'),
  subscribeUnreadable: link('open', 'fails'),
  resetLink: link('asked'),
  resetFailed: link('notReset'),
  newLink: link('renewed'),
  overdueDay: from({ open: '2026-10-22' }),
  secondBooking: from({ diary: SECOND_BOOKING }),
  secondBookingDay: from({ diary: SECOND_BOOKING, open: '2026-10-31' }),
  secondBookingEnds: from({ diary: SECOND_BOOKING, open: '2026-11-02' }),
  busy: from({ diary: BUSY, at: '2026-11-01' }),
  busyDay: from({ diary: BUSY, at: '2026-11-01', open: '2026-11-28' }),
  busyDeadlines: from({ diary: BUSY, at: '2026-11-01', open: '2026-11-21' }),
  busyAgenda: agenda({ diary: BUSY, at: '2026-11-21' }),
  happening: agenda({ now: '2026-10-30T19:40:00Z', diary: ONE_PAUSED }),
  eventMidnight: agenda({ now: '2026-10-31T00:00:00Z', diary: ONE_PAUSED, at: '2026-10-30' }),
  eventOver: agenda({ now: '2026-10-31T01:00:00Z', diary: ONE_PAUSED, at: '2026-10-30' }),
  beforeStart: agenda({ now: '2026-10-30T18:59:45Z', diary: ONE_PAUSED }),
  beforeMidnight: agenda({ now: '2026-10-30T23:59:45Z', diary: ONE_PAUSED }),
  beforeFinish: agenda({ now: '2026-10-31T00:59:45Z', diary: ONE_PAUSED }),
  needsBeforeMidnight: needs({
    view: 'agenda',
    now: '2026-10-24T22:59:45Z',
    diary: TABLES_SHARED,
  }),
  otherZone: from({ reader: NEW_YORK, open: '2026-10-31' }),
  otherZoneAgenda: agenda({ reader: NEW_YORK }),
  otherZoneNovember: agenda({ reader: NEW_YORK, at: '2026-11-21' }),
  otherZoneMidnight: from({ reader: LAGOS, open: '2026-11-28', at: '2026-11-16' }),
  otherZoneEventMidnight: agenda({ reader: NEW_YORK, now: '2026-10-31T00:00:00Z' }),
  consultation: from({ diary: ONE_MEETING, at: '2026-11-01' }),
  consultationOnly: from({
    diary: ONE_MEETING,
    show: 'events',
    at: '2026-11-01',
    open: '2026-11-19',
  }),
  consultationAgenda: agenda({ diary: ONE_MEETING }),
  consultationNextMonth: from({ diary: MEETING_NEXT_MONTH, at: '2026-12-01' }),
  consultationMixed: from({ diary: WITH_MEETINGS, at: '2026-11-02', open: '2026-11-02' }),
} as const satisfies Record<string, Start>;

export type StateName = keyof typeof SHOWN;

/** The names the Calendar's links had before this look, each at the state that now shows it. */
const BEFORE: Readonly<Record<string, StateName>> = {
  populated: 'month',
  monthEdge: 'november',
  emptyMonth: 'december',
  noneAsk: 'noneMember',
  needsMenu: 'needsMonth',
  needsEmptyMonth: 'needsDecember',
  needsEmptyDay: 'needsDay',
  needsReadOnly: 'needsDecember',
  needsTodayEmpty: 'needsNothingLate',
  consultationSwitch: 'consultation',
  consultationNotYours: 'noneMember',
  consultationCancelled: 'none',
  consultationFree: 'consultation',
};

export const isState = (name: string): name is StateName => Object.hasOwn(SHOWN, name);

export function stateNamed(name: string | undefined): StateName {
  if (name == null) return 'month';

  return isState(name) ? name : (BEFORE[name] ?? 'month');
}

export const startOf = (state: StateName): Start => SHOWN[state];

export const STATES = Object.keys(SHOWN) as readonly StateName[];

type Listed = readonly [state: StateName, title: string, words?: 'es' | 'fr' | 'pt'];

const LISTED: readonly (readonly [name: string, states: readonly Listed[]])[] = [
  [
    'Month and a day',
    [
      ['month', 'The month, as it opens'],
      ['day', 'Today open'],
      ['dayStarts', 'An event’s first day open'],
      ['overdueDay', 'A day with something overdue'],
      ['november', 'The next month'],
      ['december', 'A month with nothing, and Next'],
    ],
  ],
  [
    'Agenda',
    [
      ['agenda', 'From today'],
      ['agendaNovember', 'Moved on to November'],
    ],
  ],
  [
    'Show',
    [
      ['showMenu', 'The menu open'],
      ['eventsOnly', 'Events only, a month gone by'],
      ['eventsOnlyDay', 'Events only, a day of milestones'],
      ['eventsOnlyPart', 'Events only, a day partly hidden'],
      ['needsMonth', 'Only what needs you, month'],
      ['needsAgenda', 'Only what needs you, agenda'],
      ['needsShared', 'The day after, the tables shared'],
      ['needsNotShared', 'The day after, not shared'],
      ['needsNothingLate', 'Nothing overdue'],
      ['needsDay', 'A day with only an event'],
      ['needsDayPart', 'A day partly hidden'],
      ['needsDecember', 'A month with nothing, no Next'],
    ],
  ],
  [
    'The clock and another time zone',
    [
      ['happening', 'Happening now, and one paused'],
      ['beforeStart', 'Seconds before it starts'],
      ['beforeMidnight', 'Seconds before midnight'],
      ['eventMidnight', 'At midnight'],
      ['beforeFinish', 'Seconds before it finishes'],
      ['eventOver', 'Finished'],
      ['needsBeforeMidnight', 'Only what needs you, seconds before midnight'],
      ['otherZone', 'A reader in New York, a day open'],
      ['otherZoneAgenda', 'A reader in New York, agenda'],
      ['otherZoneNovember', 'A reader in New York, November'],
      ['otherZoneMidnight', 'A reader in Lagos, across midnight'],
      ['otherZoneEventMidnight', 'A reader in New York at the event’s midnight'],
    ],
  ],
  [
    'Busy days',
    [
      ['secondBooking', 'Two bookings on one day'],
      ['secondBookingDay', 'That day open'],
      ['secondBookingEnds', 'The day it ends, open'],
      ['needsTwoKinds', 'A day emptied, two kinds hidden'],
      ['busy', 'Four bookings on one day'],
      ['busyDay', 'The busy day open'],
      ['busyDeadlines', 'Three deadlines alike'],
      ['busyAgenda', 'Agenda, one name twice'],
      ['needsBusy', 'Only what needs you, one name twice'],
    ],
  ],
  [
    'Subscribe',
    [
      ['subscribe', 'The link'],
      ['subscribeCopied', 'Copied'],
      ['subscribeRefused', 'The copy refused'],
      ['subscribeNoApp', 'No calendar app'],
      ['subscribeLoading', 'Getting the link'],
      ['subscribeUnreadable', 'The link did not load'],
      ['resetLink', 'A reset asked for'],
      ['resetFailed', 'The reset failed'],
      ['newLink', 'A new link'],
    ],
  ],
  [
    'Loading, and nothing yet',
    [
      ['loading', 'Loading'],
      ['failed', 'Did not load'],
      ['none', 'First run'],
      ['noneMember', 'First run, may not create'],
    ],
  ],
  [
    'Consultations',
    [
      ['consultation', 'Only a consultation'],
      ['consultationOnly', 'Hidden by Events only'],
      ['consultationAgenda', 'Agenda'],
      ['consultationNextMonth', 'One next month'],
      ['consultationMixed', 'Beside events'],
    ],
  ],
  [
    'In other languages',
    [
      ['month', 'The month, in French', 'fr'],
      ['otherZoneMidnight', 'Across midnight, in Spanish', 'es'],
      ['otherZoneMidnight', 'Across midnight, in French', 'fr'],
      ['otherZoneMidnight', 'Across midnight, in Portuguese', 'pt'],
      ['needsAgenda', 'Only what needs you, in Portuguese', 'pt'],
      ['subscribe', 'Subscribe, in Spanish', 'es'],
    ],
  ],
];

/** The states as the design demo lists them. */
export const CALENDAR_BOARDS = LISTED.map(([name, states]) => ({
  page: `Calendar · ${name}`,
  boards: states.map(([state, title, words]) => ({
    title,
    what: state,
    href: `/demo/calendar?state=${state}${words == null ? '' : `&words=${words}`}`,
  })),
}));
