import { calledOff, wallDay } from '@soirely/domain';

import { type Shown, shownEvent } from '../events/EventsModel.ts';
import { type SampleEvent, sampleEvent } from '../events/EventsSample.ts';
import type { NoReply } from '../events/ReplyBy.ts';
import type { AskOpen, Outcome } from '../makeLiveQuestion/makeLiveQuestionRules.ts';
import type { RoomStateName } from '../service/ServiceRoomModel.ts';
import { refusedWords } from '../whosHere/WhosHereModel.ts';
import {
  type Figure,
  type Move,
  type Needs,
  type Pill,
  type Reader,
  type Run,
  type SetUp,
  type Stage,
  type StageState,
  type Staffer,
  type Task,
  WORDS,
  cover,
  coverPills,
  coveredWords,
  dayNeeds,
  dayWords,
  nextMove,
  plannedWords,
  planningNeeds,
  setUpOf,
  stageOf,
  staffFacts,
  staffHere,
  timeWords,
  todayOf,
  whenWords,
} from './overviewStagesRules.ts';

export type { Pill, PillMark } from './overviewStagesRules.ts';

export interface ComingRow {
  title: string;
  day: string;
  kind: 'automatic' | 'event';
}

/** People, each once. A companion of a guest who has not said Coming is Held, and in none of the replies. */
export interface GuestCounts {
  list: number;
  /** Of the people on the list, those who come with a guest. */
  companions: number;
  invited: number;
  coming: number;
  maybe: number;
  noReply: number;
  held: number;
  /** Of the held, those whose guest has not replied. */
  heldNoReply: number;
  notComing: number;
}

/** What Reply by and Dates say before replies close sooner: No reply, and who waits on them. */
export function owedOf({ noReply, heldNoReply }: GuestCounts): NoReply {
  return { guests: noReply, companions: heldNoReply };
}

/** What the page is told about one event at one moment; everything it draws is worked out from this. */
export interface Told {
  load: 'loading' | 'failed' | 'loaded';
  event: SampleEvent;
  now: string;
  reader: Reader;
  replyBy: string | null;
  guests: GuestCounts;
  unseated: number | null;
  budget: { settled: string; potential: string } | null;
  waiting: number | null;
  tasks: readonly Task[];
  picksClose: string | null;
  arrived: number | null;
  staff: readonly Staffer[];
  run: Run | null;
  service: string | null;
  offlineAsOf: string | null;
  largerText: boolean;
  /** The Service demo's state that shows this event's service at this minute; null where it has none. */
  serviceDemo: RoomStateName | null;
  /** Whether the room the Seating demo draws has a chair for everybody who sits at this minute. */
  seatingDemo: boolean;
  /** Its cover's own colours, from the deepest, where they are not the drawn ones. */
  cover?: readonly [string, string, string];
}

/** What holds an event back from its guests: a pause that can end, or having been called off, which cannot. */
export type Standing = 'paused' | 'calledOff';

function standingOf({ event }: Told): Standing | null {
  if (event.status === 'paused') return 'paused';

  return calledOff(event) ? 'calledOff' : null;
}

export interface StageSample extends Told {
  stage: Stage;
  name: string;
  zone: string;
  today: string;
  when: string;
  venue: string | null;
  pills: readonly Pill[];
  standing: Standing | null;
  asOf: string | null;
  figures: readonly Figure[];
  setUp: SetUp | null;
  needs: Needs;
  coming: readonly ComingRow[];
  people: { strong: string | null; line: string };
}

export const MANAGER: Reader = {
  id: 'manager',
  edits: true,
  creates: true,
  budget: true,
  messages: true,
  invites: true,
  actsOnDates: true,
  seating: true,
  checkIn: true,
  covers: true,
};

export const VIEWER: Reader = {
  id: 'viewer',
  edits: false,
  creates: false,
  budget: false,
  messages: false,
  invites: false,
  actsOnDates: false,
  seating: true,
  checkIn: true,
  covers: false,
};

/** Acts on the event's dates and can neither edit nor create events: no role is in this position today. */
export const DATE_KEEPER: Reader = {
  ...MANAGER,
  id: 'dateKeeper',
  edits: false,
  creates: false,
};

const NO_SEATING: Reader = { ...MANAGER, id: 'noSeating', seating: false };

export const VIEWER_LOOKING = {
  name: 'Sade Bello',
  initials: 'SB',
  email: 'sade@ashcomberooms.example',
  role: null,
};

function found(id: string): SampleEvent {
  const event = sampleEvent(id);
  if (event == null) throw new Error('The sample wedding has gone from the demo’s events.');

  return event;
}

const WEDDING = found('evt-wed-4');

const DRAFT: SampleEvent = {
  ...WEDDING,
  id: 'overview-stages-draft',
  status: 'draft',
  venue: null,
  arrivalNote: null,
};

const TOBES_DRAFT: SampleEvent = {
  ...DRAFT,
  id: 'overview-stages-draft-tobe',
  name: 'Adaeze & Tobe’s wedding',
  hosts: ['Adaeze Nwankwo', 'Tobe Nwankwo'],
};

const LONG_WORD_DRAFT: SampleEvent = {
  ...DRAFT,
  id: 'overview-stages-draft-birthday',
  name: 'Oluwadamilare’s birthday',
  type: 'birthday',
  hosts: ['Oluwadamilare Ojo'],
};

/** By its id, as its name can be changed. */
export function isTheWedding({ id }: SampleEvent): boolean {
  return id === WEDDING.id || id === DRAFT.id;
}

const ENDED = { startsAt: '2026-09-03T17:00:00Z', endsAt: '2026-09-05T14:00:00Z' };
const RENAMED = { name: 'Adaeze & Tunde’s white wedding' };

const TASKS: readonly Task[] = [
  {
    key: 'finalNumbers',
    title: 'Give final numbers to the kitchen',
    short: 'final numbers',
    due: '2026-11-02',
  },
  { key: 'tables', title: 'Share tables', short: 'tables', due: '2026-11-03' },
];

const ON_THE_LIST: GuestCounts = {
  list: 156,
  companions: 6,
  invited: 0,
  coming: 0,
  maybe: 0,
  noReply: 0,
  held: 0,
  heldNoReply: 0,
  notComing: 0,
};

const SETUP: Told = {
  load: 'loaded',
  event: DRAFT,
  now: '2026-09-12T08:41:00Z',
  reader: MANAGER,
  replyBy: null,
  guests: ON_THE_LIST,
  unseated: null,
  budget: null,
  waiting: 0,
  tasks: [],
  picksClose: null,
  arrived: 0,
  staff: [],
  run: null,
  service: null,
  offlineAsOf: null,
  largerText: false,
  serviceDemo: null,
  seatingDemo: false,
};

const PLANNING: Told = {
  ...SETUP,
  event: WEDDING,
  now: '2026-10-24T08:41:00Z',
  replyBy: '2026-11-04',
  guests: {
    ...ON_THE_LIST,
    invited: 142,
    coming: 96,
    maybe: 10,
    noReply: 21,
    held: 6,
    heldNoReply: 4,
    notComing: 9,
  },
  unseated: 40,
  budget: { settled: '£18,400', potential: '£24,900' },
  waiting: 1,
  tasks: TASKS,
  picksClose: '2026-10-30',
  seatingDemo: true,
};

const DAY_ONE = '2026-11-05';
const DAY_TWO = '2026-11-06';

function staffer(
  id: string,
  name: string,
  job: string,
  station: string | null,
  shift: readonly [string, string],
  here: boolean,
): Staffer {
  return {
    id,
    name,
    job,
    station,
    home: station,
    placedBy: null,
    leads: null,
    starts: `${DAY_ONE}T${shift[0]}:00Z`,
    ends: `${shift[1] < shift[0] ? DAY_TWO : DAY_ONE}T${shift[1]}:00Z`,
    here,
    left: false,
    movedOff: [],
  };
}

const EVENING = ['18:00', '23:00'] as const;

const ROSTER: readonly Staffer[] = [
  staffer('tariq', 'Tariq Hassan', 'Kitchen porter', null, ['16:00', '21:00'], false),
  staffer('ngozi', 'Ngozi Eze', 'Bartender', 'Bar', ['17:00', '23:30'], false),
  staffer('chidi', 'Chidi Okeke', 'Waiter', 'Garden room', EVENING, true),
  staffer('wale', 'Wale Akande', 'Waiter', 'Main hall', EVENING, true),
  staffer('sade', 'Sade Bankole', 'Waiter', 'Main hall', EVENING, true),
  staffer('ifeoma', 'Ifeoma Nduka', 'Floor lead', null, ['16:00', '01:00'], true),
  {
    ...staffer('bisi', 'Bisi Okon', 'Cook', 'Hot kitchen', ['15:00', '23:00'], true),
    leads: 'Hot kitchen',
  },
  staffer('kunle', 'Kunle Ajayi', 'Kitchen porter', null, ['10:00', '14:00'], false),
];

const NAMESAKE = staffer(
  'ngozi-waiter',
  'Ngozi Eze',
  'Waiter',
  'Main hall',
  ['18:00', '23:30'],
  false,
);

const SECOND_WALE = staffer('wale-garden', 'Wale Akande', 'Waiter', 'Garden room', EVENING, true);
const THIRD_WALE = staffer('wale-hall', 'Wale Akande', 'Waiter', 'Main hall', EVENING, true);

function changed(staff: readonly Staffer[], id: string, change: Partial<Staffer>): Staffer[] {
  const moved = change.station === undefined ? {} : { placedBy: nextMove(staff) };

  return staff.map((one) => (one.id === id ? { ...one, ...change, ...moved } : one));
}

function covered(id: string): { staff: readonly Staffer[]; move: Move } {
  const moved = cover(ROSTER, id, 'Bar', `${DAY_ONE}T18:12:00Z`);
  if (moved == null) throw new Error('The sample roster no longer has this person to move.');

  return moved;
}

const IFEOMA_ON_BAR = covered('ifeoma');
const BISI_ON_BAR = covered('bisi');
const BOTH_IN = changed(changed(ROSTER, 'tariq', { here: true }), 'ngozi', { here: true });
const EVERYONE_IN = changed(BOTH_IN, 'kunle', { left: true });

const DAY: Told = {
  ...PLANNING,
  now: `${DAY_ONE}T18:12:00Z`,
  guests: {
    ...ON_THE_LIST,
    companions: 0,
    invited: 156,
    coming: 118,
    noReply: 14,
    notComing: 24,
  },
  unseated: 2,
  budget: null,
  waiting: 0,
  arrived: 41,
  staff: ROSTER,
  run: {
    now: 'Welcome drinks',
    ends: `${DAY_ONE}T19:00:00Z`,
    next: 'Grand entrance',
    nextAt: `${DAY_ONE}T19:30:00Z`,
    behind: 0,
  },
  service: WORDS.serviceNotStarted,
  seatingDemo: false,
};

const COVERED: Told = { ...DAY, staff: IFEOMA_ON_BAR.staff };

const CALM: Told = { ...DAY, unseated: 0, staff: EVERYONE_IN };

const BEFORE_MIDNIGHT: Told = {
  ...CALM,
  now: `${DAY_ONE}T23:55:00Z`,
  run: {
    now: 'Last dance',
    ends: '2026-11-06T00:10:00Z',
    next: 'Carriages',
    nextAt: '2026-11-06T00:10:00Z',
    behind: 0,
  },
};

const MEAL: Told = {
  ...DAY,
  now: `${DAY_ONE}T21:20:00Z`,
  unseated: 0,
  arrived: 109,
  staff: BOTH_IN,
  run: {
    now: 'Dinner is served',
    ends: `${DAY_ONE}T22:09:00Z`,
    next: 'Fireworks',
    nextAt: `${DAY_ONE}T22:15:00Z`,
    behind: 4,
  },
  service: 'Service · Main course · course 2 of 3 since 21:09',
  serviceDemo: 'weddingDinner',
};

const GALA_LATE = [72, 58, 45, 40, 31, 24, 16, 12];
const GALA_NOW = `${DAY_ONE}T18:12:00Z`;
const GALA_HALLS = 18;

function minutesBefore(moment: string, minutes: number): string {
  return new Date(Date.parse(moment) - minutes * 60_000).toISOString();
}

function galaStaff(): Staffer[] {
  const person = (index: number, change: Partial<Staffer>): Staffer => ({
    ...staffer(
      `gala-${index}`,
      `Gala staff ${index}`,
      'Waiter',
      `Hall ${(index % GALA_HALLS) + 1}`,
      ['17:00', '23:00'],
      true,
    ),
    ...change,
  });
  const due = [...GALA_LATE, -8].map((late, index) =>
    person(index, {
      here: false,
      starts: minutesBefore(GALA_NOW, late),
      ...(index === 0 ? { station: 'Cocktail bar' } : index === 1 ? { station: 'Cloakroom' } : {}),
    }),
  );
  const morning = { starts: `${DAY_ONE}T08:00:00Z`, ends: `${DAY_ONE}T12:00:00Z` };

  return [
    ...due,
    ...Array.from({ length: 3 }, (_, index) => person(9 + index, { here: false, ...morning })),
    ...Array.from({ length: 5 }, (_, index) =>
      person(12 + index, { here: false, left: true, ...morning }),
    ),
    ...Array.from({ length: 83 }, (_, index) => person(17 + index, {})),
  ];
}

const GALA: Told = {
  ...DAY,
  event: {
    ...WEDDING,
    id: 'overview-stages-gala',
    name: 'Winter charity gala',
    type: 'gala',
    venue: { name: 'Guildhall', address: '', place: 'Guildhall, London' },
    arrivalNote: null,
    startsAt: `${DAY_ONE}T17:30:00Z`,
    endsAt: `${DAY_ONE}T23:00:00Z`,
    hosts: ['Amara Nwosu'],
  },
  now: GALA_NOW,
  replyBy: '2026-10-22',
  guests: { ...DAY.guests, list: 500, invited: 500, coming: 431, noReply: 41, notComing: 28 },
  unseated: 18,
  arrived: 212,
  staff: galaStaff(),
  run: {
    now: 'Drinks reception',
    ends: `${DAY_ONE}T18:30:00Z`,
    next: 'Dinner',
    nextAt: `${DAY_ONE}T18:30:00Z`,
    behind: 0,
  },
};

const BIRTHDAY: Told = {
  ...DAY,
  event: {
    ...WEDDING,
    id: 'overview-stages-dinner',
    name: 'Chidi’s 40th birthday dinner',
    type: 'birthday',
    venue: { name: 'Home', address: '', place: 'Home' },
    arrivalNote: null,
    startsAt: '2026-11-14T19:00:00Z',
    endsAt: '2026-11-14T23:00:00Z',
    hosts: ['Chidi Anozie'],
  },
  now: '2026-11-14T19:20:00Z',
  replyBy: '2026-11-07',
  guests: { ...DAY.guests, list: 20, invited: 20, coming: 18, noReply: 0, notComing: 2 },
  unseated: null,
  arrived: 12,
  staff: [],
  run: null,
  service: null,
};

const FINISHED: Told = {
  ...DAY,
  now: '2026-11-09T09:41:00Z',
  arrived: 112,
  unseated: 0,
  staff: [],
  run: null,
  service: null,
};

const LONG_NAME: Told = {
  ...COVERED,
  event: {
    ...WEDDING,
    id: 'overview-stages-weekend',
    name: 'The Okonkwo-Adeyemi and Bakare families’ golden wedding anniversary weekend',
    type: 'anniversary',
    hosts: ['Ngozi Okonkwo-Adeyemi', 'Femi Bakare'],
  },
  largerText: true,
};

/** The names no made-up guest of an event has: its hosts, and who works on it. */
export function notGuestsOf({ event, staff }: Told): ReadonlySet<string> {
  const team = isTheWedding(event) ? ROSTER : staff;

  return new Set([
    ...event.hosts,
    ...(isTheWedding(event) || event.id === TOBES_DRAFT.id ? WEDDING.hosts : []),
    ...team.map((one) => one.name),
  ]);
}

const ADESEWA = 'Adesewa Oluwadamilola Adeyemi-Balogun';
const ADESEWA_IN_GARDEN = changed(ROSTER, 'chidi', { name: ADESEWA });

export const TOLD: Record<StageState, Told> = {
  setup: { ...SETUP, event: { ...DRAFT } },
  setupNoHost: { ...SETUP, event: { ...DRAFT, hosts: [] } },
  setupEnded: { ...SETUP, event: { ...DRAFT, ...ENDED } },
  setupEndedNoHost: { ...SETUP, event: { ...DRAFT, ...ENDED, hosts: [] } },
  setupEndedView: { ...SETUP, event: { ...DRAFT, ...ENDED }, reader: VIEWER },
  setupEndedAsked: { ...SETUP, event: { ...DRAFT, ...ENDED } },
  setupTobe: { ...SETUP, event: TOBES_DRAFT },
  setupLongWord: { ...SETUP, event: LONG_WORD_DRAFT },
  setupNameKept: { ...SETUP, event: { ...DRAFT } },
  setupNameGoes: { ...SETUP, event: { ...DRAFT } },
  makeLive: { ...SETUP, event: { ...DRAFT } },
  makeLive200: { ...SETUP, event: { ...DRAFT } },
  makeLiveLongWord: { ...SETUP, event: LONG_WORD_DRAFT },
  makeLiveMaking200: { ...SETUP, event: { ...DRAFT } },
  makeLiveFails: { ...SETUP, event: { ...DRAFT } },
  makeLiveFailed200: { ...SETUP, event: { ...DRAFT } },
  makeLiveRenames: { ...SETUP, event: { ...DRAFT } },
  makeLiveRenamed200: { ...SETUP, event: { ...DRAFT, ...RENAMED } },
  makeLiveTaken: { ...SETUP, event: { ...DRAFT } },
  makeLiveByOther: wentLive({ ...SETUP, event: { ...DRAFT } }),
  makeLiveByOther200: wentLive({ ...SETUP, event: { ...DRAFT } }),
  makeLiveHostGoes: { ...SETUP, event: { ...DRAFT } },
  makeLiveHostGone: { ...SETUP, event: { ...DRAFT, hosts: [] } },
  makeLiveEnds: { ...SETUP, event: { ...DRAFT } },
  planning: PLANNING,
  planningInOrder: { ...PLANNING, replyBy: '2026-11-01' },
  planningStatic: { ...PLANNING, reader: DATE_KEEPER },
  planningUnsent: wentLive({ ...SETUP, event: { ...DRAFT } }),
  planningUnsentView: { ...wentLive({ ...SETUP, event: { ...DRAFT } }), reader: VIEWER },
  day: DAY,
  dayAll: DAY,
  dayOffline: { ...DAY, offlineAsOf: '18:07' },
  dayCoverOffline: { ...DAY, offlineAsOf: '18:12' },
  dayCovered: COVERED,
  dayUndoLate: { ...DAY, staff: changed(ROSTER, 'ifeoma', { station: 'Main hall' }) },
  dayUndoStale: COVERED,
  dayUndoNewLead: { ...DAY, staff: BISI_ON_BAR.staff },
  dayNoLength: { ...DAY, run: DAY.run == null ? null : { ...DAY.run, ends: null } },
  dayMeal: MEAL,
  daySameName: { ...DAY, staff: [...ROSTER, NAMESAKE] },
  dayCoverNames: { ...DAY, staff: [...ROSTER, SECOND_WALE] },
  daySameAll: { ...DAY, staff: [...ROSTER, THIRD_WALE] },
  dayCoverLead: DAY,
  dayVacated: { ...DAY, staff: BISI_ON_BAR.staff },
  dayVacatedStale: { ...DAY, staff: BISI_ON_BAR.staff },
  dayLongLate: { ...DAY, staff: changed(ROSTER, 'tariq', { name: ADESEWA }) },
  dayCoverOpen: DAY,
  dayCoverLong: { ...DAY, staff: ADESEWA_IN_GARDEN },
  dayNarrow: DAY,
  dayNarrowCoverOffline: { ...DAY, staff: ADESEWA_IN_GARDEN, offlineAsOf: '18:12' },
  dayBeforeMidnight: BEFORE_MIDNIGHT,
  dayAtMidnight: { ...BEFORE_MIDNIGHT, now: '2026-11-06T00:00:00Z' },
  dayFiveKinds: { ...DAY, waiting: 1 },
  dayThreeKinds: { ...DAY, reader: NO_SEATING },
  dayLarge: GALA,
  dayCalm: CALM,
  small: BIRTHDAY,
  finished: FINISHED,
  canView: { ...PLANNING, reader: VIEWER },
  longName: LONG_NAME,
  loading: { ...PLANNING, load: 'loading' },
  failed: { ...PLANNING, load: 'failed' },
  partFailed: { ...PLANNING, waiting: null },
};

/** What somebody else does to the draft while its question stands open. Make live learns of it as it is answered. */
export type Meanwhile = 'renamed' | 'madeLive' | 'hostGone' | 'ended';

/** The states that open on Make live's question, or where it closed as the draft can no longer go live, and what its first answer brings. */
export const ASKED: Partial<
  Record<StageState, { opens: AskOpen['at'] | 'blocked'; brings?: Meanwhile | 'failure' }>
> = {
  setupEndedAsked: { opens: 'blocked' },
  makeLive: { opens: 'asking' },
  makeLive200: { opens: 'asking' },
  makeLiveLongWord: { opens: 'asking' },
  makeLiveMaking200: { opens: 'making' },
  makeLiveFails: { opens: 'asking', brings: 'failure' },
  makeLiveFailed200: { opens: 'failed' },
  makeLiveRenames: { opens: 'asking', brings: 'renamed' },
  makeLiveRenamed200: { opens: 'asking' },
  makeLiveTaken: { opens: 'asking', brings: 'madeLive' },
  makeLiveByOther: { opens: 'changed' },
  makeLiveByOther200: { opens: 'changed' },
  makeLiveHostGoes: { opens: 'asking', brings: 'hostGone' },
  makeLiveHostGone: { opens: 'blocked' },
  makeLiveEnds: { opens: 'asking', brings: 'ended' },
};

const MEANWHILE: Record<Meanwhile, (told: Told) => Told> = {
  renamed: (told) => ({ ...told, event: { ...told.event, ...RENAMED } }),
  madeLive: wentLive,
  hostGone: (told) => ({ ...told, event: { ...told.event, hosts: [] } }),
  ended: (told) => ({ ...told, event: { ...told.event, ...ENDED } }),
};

/** What Make live finds of a draft that was asked about as `told`, and the event as it is then. */
export function answered(
  told: Told,
  brings: Meanwhile | 'failure' | null,
): { outcome: Outcome; now: Told } {
  if (brings === 'failure') return { outcome: 'failed', now: told };
  const now = brings == null ? told : MEANWHILE[brings](told);
  if (now.event.status === 'live') return { outcome: 'madeByOther', now };
  if (staged(now).setUp?.step !== 'makeLive') return { outcome: 'blocked', now };
  if (now.event.name !== told.event.name) return { outcome: 'renamed', now };

  return { outcome: 'made', now: wentLive(now) };
}

export function retried(told: Told): Told {
  return {
    ...told,
    load: 'loaded',
    offlineAsOf: null,
    waiting: told.waiting ?? PLANNING.waiting,
  };
}

/** Made live, the draft is its own record and nothing more: the same clock, reader, hosts, dates, venue, reply date and guests. Pressing Make live moves no day and invites nobody, so nothing comes from another sample. */
export function wentLive(draft: Told): Told {
  return { ...draft, event: { ...draft.event, status: 'live' } };
}

export interface BarStart {
  words: string;
  /** The same sentence as it is said aloud, where a name in it is told apart by more than itself. */
  heard?: string;
  move: Move | null;
  /** The roster as another session has left it since, which the page learns of when Undo is pressed. */
  since: readonly Staffer[] | null;
}

const IFEOMA = 'Ifeoma Nduka';
const BISI = 'Bisi Okon';

export const BARS: Partial<Record<StageState, BarStart>> = {
  dayCovered: { words: coveredWords(IFEOMA, 'Bar'), move: IFEOMA_ON_BAR.move, since: null },
  dayUndoLate: { words: refusedWords('movedAgain', IFEOMA), move: null, since: null },
  dayUndoStale: {
    words: coveredWords(IFEOMA, 'Bar'),
    move: IFEOMA_ON_BAR.move,
    since: changed(IFEOMA_ON_BAR.staff, 'ifeoma', { station: 'Main hall' }),
  },
  dayUndoNewLead: {
    words: coveredWords(BISI, 'Bar'),
    move: BISI_ON_BAR.move,
    since: changed(BISI_ON_BAR.staff, 'wale', { station: 'Hot kitchen', leads: 'Hot kitchen' }),
  },
  dayVacated: { words: coveredWords(BISI, 'Bar'), move: BISI_ON_BAR.move, since: null },
  dayVacatedStale: {
    words: coveredWords(BISI, 'Bar'),
    move: BISI_ON_BAR.move,
    since: changed(BISI_ON_BAR.staff, 'bisi', { station: 'Main hall' }),
  },
};

export const OPENS_ALL: readonly StageState[] = ['dayAll'];

/** The sample's events as a list of events has them, each by the state that is its own page; one is listed beside another only where both stand at the same minute. */
export const LISTED: readonly StageState[] = ['day', 'dayLarge', 'small', 'setup', 'setupTobe'];

export interface PhoneWindow {
  width: number;
  height: number;
  /** What the status bar takes of it. */
  top: number;
  textScale: number;
}

const SHORT_WINDOW = { width: 360, top: 24, textScale: 2 } as const;
export const SMALL_WINDOW = { ...SHORT_WINDOW, height: 640 } as const;

/** The states a phone draws in a window of a set size with text at a set size. It is told nothing else: the page measures the window as it measures a whole phone. The two whose name is kept or goes are 2 points apart, as an iPhone and an Android phone measure the same name up to a point apart. */
export const WINDOWS: Partial<Record<StageState, PhoneWindow>> = {
  setupNameKept: { ...SHORT_WINDOW, height: 564 },
  setupNameGoes: { ...SHORT_WINDOW, height: 562 },
  makeLive200: SMALL_WINDOW,
  makeLiveMaking200: SMALL_WINDOW,
  makeLiveFailed200: SMALL_WINDOW,
  makeLiveRenamed200: SMALL_WINDOW,
  makeLiveByOther200: SMALL_WINDOW,
};

/** How wide an iPad draws Who's here in these states: the narrowest window another app leaves it beside. */
export const NARROWED: Partial<Record<StageState, number>> = {
  dayNarrow: 507,
  dayNarrowCoverOffline: 507,
};

/** The states that open with Cover's sheet already open, on a station and with somebody chosen. */
export const COVERING: Partial<Record<StageState, { station: string; chosen: string }>> = {
  dayCoverOffline: { station: 'Bar', chosen: 'ifeoma' },
  dayCoverLead: { station: 'Bar', chosen: 'bisi' },
  dayCoverOpen: { station: 'Bar', chosen: 'ifeoma' },
  dayCoverLong: { station: 'Bar', chosen: 'chidi' },
  dayNarrowCoverOffline: { station: 'Bar', chosen: 'chidi' },
};

function dateOf(day: string): string {
  return dayWords(day).split(' ').slice(1).join(' ');
}

function arrivedOf(told: Told, to: Figure['to']): Figure[] {
  if (told.arrived == null || !told.reader.checkIn) return [];

  return [
    {
      key: 'arrived',
      label: 'Arrived',
      value: String(told.arrived),
      line: told.guests.coming === 0 ? null : `of ${told.guests.coming}`,
      to,
    },
  ];
}

function figuresOf(told: Told, stage: Stage): Figure[] {
  const { guests, reader } = told;
  const seated = told.unseated != null && reader.seating;
  if (stage === 'setup') return [];
  if (stage === 'finished') return arrivedOf(told, null);
  if (stage === 'day')
    return [
      ...arrivedOf(told, 'checkIn'),
      ...(told.staff.length === 0
        ? []
        : [
            {
              key: 'staffHere',
              label: 'Staff here',
              value: String(staffHere(told.staff)),
              line: `of ${told.staff.length}`,
              to: 'whosHere' as const,
            },
          ]),
      ...(seated
        ? [
            {
              key: 'withSeat',
              label: 'With a seat',
              value: String(guests.coming - (told.unseated ?? 0)),
              line: `of ${guests.coming} coming`,
              to: 'seating' as const,
            },
          ]
        : []),
    ];

  const replies: Figure[] = [
    {
      key: 'coming',
      label: 'Coming',
      value: String(guests.coming),
      line: `of ${guests.invited} invited`,
      to: 'coming',
    },
    {
      key: 'noReply',
      label: 'No reply',
      value: String(guests.noReply),
      line:
        told.replyBy == null ? `of ${guests.invited} invited` : `Reply by ${dateOf(told.replyBy)}`,
      to: 'noReply',
    },
  ];

  return [
    ...(guests.invited > 0 ? replies : []),
    ...(seated
      ? [
          {
            key: 'withoutSeat',
            label: 'Without a seat',
            value: String(told.unseated),
            line: `of ${guests.coming} coming`,
            to: 'seating' as const,
          },
        ]
      : []),
    ...(told.budget == null || !reader.budget
      ? []
      : [
          {
            key: 'budget',
            label: 'Budget',
            value: told.budget.settled,
            suffix: 'settled',
            line: `${told.budget.potential} if all come`,
            to: 'budget' as const,
          },
        ]),
  ];
}

const COMING_SHOWN = 3;

function comingOf(told: Told, stage: Stage, today: string): ComingRow[] {
  const { event } = told;
  const at = Date.parse(told.now);
  const before = stage === 'setup' || stage === 'planning';
  const rows: (ComingRow | null)[] = [
    told.picksClose == null || !before
      ? null
      : { title: 'Picks close', day: told.picksClose, kind: 'automatic' },
    told.replyBy == null || !before
      ? null
      : { title: 'Replies close', day: told.replyBy, kind: 'automatic' },
    Date.parse(event.startsAt) <= at
      ? null
      : {
          title: `${event.name} starts`,
          day: wallDay(event.startsAt, event.timeZone),
          kind: 'event',
        },
    Date.parse(event.endsAt) <= at
      ? null
      : { title: `${event.name} ends`, day: wallDay(event.endsAt, event.timeZone), kind: 'event' },
  ];

  return rows
    .filter((row) => row != null)
    .filter((row) => row.day >= today)
    .sort((one, other) => one.day.localeCompare(other.day))
    .slice(0, COMING_SHOWN);
}

function needsOf(told: Told, stage: Stage): Needs {
  if (stage === 'planning')
    return planningNeeds({
      guests: told.guests,
      waiting: told.waiting,
      tasks: told.tasks,
      replyBy: told.replyBy,
      reader: told.reader,
      today: wallDay(told.now, told.event.timeZone),
    });
  if (stage !== 'day') return { rows: [], count: 0, failed: null };

  return dayNeeds(
    {
      ...staffFacts(told.staff, told.now),
      unseated: told.unseated ?? 0,
      coming: told.guests.coming,
      waiting: told.waiting ?? 0,
    },
    told.reader,
    told.event.timeZone,
  );
}

function peopleOf(told: Told, stage: Stage): StageSample['people'] {
  const { guests, event } = told;
  if (stage === 'setup') return { strong: null, line: `${guests.list} on the list` };
  if (stage === 'planning' || guests.invited === 0 || calledOff(event))
    return { strong: null, line: `Hosts · ${event.hosts.join(' and ')}` };

  return { strong: `${guests.coming} coming`, line: `of ${guests.invited} invited` };
}

export function staged(told: Told): StageSample {
  const { event, now } = told;
  const zone = event.timeZone;
  const standing = standingOf(told);
  const off = standing === 'calledOff';
  const dated = {
    ...{ draft: event.status === 'draft', paused: standing === 'paused', calledOff: off },
    ...{ zone, ...event },
  };
  const stage = stageOf(dated, now);
  const today = todayOf(now, zone);
  const venue = event.venue?.place ?? null;

  return {
    ...told,
    stage,
    name: event.name,
    zone,
    today,
    when: off ? plannedWords(dated) : whenWords(dated),
    venue,
    pills: coverPills(dated, now),
    standing,
    asOf: stage === 'day' && told.offlineAsOf == null ? timeWords(now, zone) : null,
    figures: off ? [] : figuresOf(told, stage),
    setUp:
      stage === 'setup'
        ? setUpOf({ ...event, venue, replyBy: told.replyBy }, now, told.reader.edits)
        : null,
    needs: needsOf(told, stage),
    coming: off ? [] : comingOf(told, stage, today),
    people: peopleOf(told, stage),
  };
}

export const SAMPLES = Object.fromEntries(
  Object.entries(TOLD).map(([state, told]) => [state, staged(told)]),
) as Record<StageState, StageSample>;

export function shownSample(sample: Pick<Told, 'event' | 'now'>): Shown {
  return shownEvent(sample.event, new Date(sample.now));
}
