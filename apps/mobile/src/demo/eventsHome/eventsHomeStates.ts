import type { EventsFilters } from '@soirely/domain';
import { NO_EVENTS_FILTERS } from '@soirely/domain';

import type { Order, Read, Reads } from './eventsHomeReads.ts';
import { type Can, PAST_PAGE, type Tab, type Tile } from './eventsHomeRules.ts';
import {
  CROWDED,
  DRAFTS_ONLY,
  type ListEvent,
  NOBODY_COMING,
  NOBODY_REPLIED,
  NOTHING_FINISHED,
  NO_DRAFTS,
  ONE_DRAFT,
  OPEN_EVENING_ON,
  PAST_MIDNIGHT,
  PAUSED,
  PAUSED_FIRST,
  PLANNING,
  SINCE_WEDNESDAY,
  TWO_DRAFTS,
  TWO_ON,
  WEDDING_ON,
  pastOf,
  weddingPlanned,
} from './eventsHomeSample.ts';

export type Level = 'top' | 'type' | 'when' | 'hosts';
export type Held = 'phone' | 'upright' | 'onItsSide';

/** Where the page stands as a state opens: at its top, with the search field, the tabs or a row at the top of its room, or at its end. */
export type OpensAt = 'top' | 'field' | 'tabs' | 'end' | { row: string };

export type Who = 'host' | 'efe' | 'tomi';

export interface Start {
  at: string;
  events: readonly ListEvent[];
  who: Who;
  can: Can;
  opensAt: Record<Held, OpensAt>;
  tab: Tab;
  query: string;
  filters: EventsFilters;
  tile: Tile | null;
  filterAt: Partial<Record<Held, Level>>;
  typedDates: { from: string; to: string } | null;
  pastShown: number;
  /** How many tries for more of Past fail before one lands; -1 for a state that opens with one failed. */
  moreFails: number;
  moreFailed: boolean;
  /** How many tries to resume a paused event fail before one lands. */
  resumeFails: number;
  load: 'loading' | 'failed' | 'loaded';
  reads: Reads;
  order: Order;
  losesAfter: number | null;
  enquiries: boolean;
}

export const HOST: Can = { create: true, edit: true, runs: true, guests: true };
export const EFE: Can = { create: false, edit: false, runs: true, guests: true };
const TOMI: Can = { create: false, edit: false, runs: false, guests: false };

const anywhere = (spot: OpensAt) => ({ phone: spot, upright: spot, onItsSide: spot }) as const;
export const FRESH: Reads = { list: { kind: 'fresh' }, runs: {}, people: {} };

const from = (at: string, events: readonly ListEvent[], rest: Partial<Start> = {}): Start => ({
  at,
  events,
  who: 'host',
  can: HOST,
  opensAt: anywhere('top'),
  tab: 'upcoming',
  query: '',
  filters: NO_EVENTS_FILTERS,
  tile: null,
  filterAt: {},
  typedDates: null,
  pastShown: PAST_PAGE,
  moreFails: 0,
  moreFailed: false,
  resumeFails: 0,
  load: 'loaded',
  reads: FRESH,
  order: 'together',
  losesAfter: null,
  enquiries: false,
  ...rest,
});

const SATURDAY = '2026-10-24T09:41:00+01:00';
const saturday = (rest: Partial<Start> = {}, events: readonly ListEvent[] = PLANNING) =>
  from(SATURDAY, events, rest);
const day = (time: string, on = '2026-11-05') => `${on}T${time}:00Z`;

const kept = (time: string, on?: string): Read => ({ kind: 'kept', at: Date.parse(day(time, on)) });
const NEVER: Read = { kind: 'never' };

const WED = 'evt-wed-4';
const DINNER = 'evt-halden-dinner-1';
const RETREAT = 'evt-halden-retreat-1';
const CONFERENCE = 'evt-northfield-autumn-1';

const AT_FIELD = { opensAt: { phone: 'field', upright: 'top', onItsSide: 'top' } } as const;
const AT_TABS = { opensAt: { phone: 'tabs', upright: 'top', onItsSide: 'top' } } as const;
const MOVED_UP = { opensAt: { phone: 'tabs', upright: 'top', onItsSide: 'tabs' } } as const;
const AT_END = { opensAt: anywhere('end') } as const;
const AT_STEPS = { opensAt: { phone: 'end', upright: 'top', onItsSide: 'end' } } as const;

const filters = (some: Partial<EventsFilters>): EventsFilters => ({
  ...NO_EVENTS_FILTERS,
  ...some,
});
const TYPES = ['wedding', 'birthday'] as const;
const SIX = filters({
  types: TYPES,
  when: { kind: 'month' },
  hosts: ['Halden Bank Events Committee', 'Ireti Balogun', 'Oluwaseun Adebayo-Williams and family'],
});
const OCTOBER = filters({ when: { kind: 'between', from: '2026-10-01', to: '2026-10-31' } });
const openAt = (level: Level) => ({ phone: level, upright: level, onItsSide: level }) as const;

/** Offline since 19:12: five reads, each last landed at its own time. */
const FIVE_KEPT: Reads = {
  list: kept('19:02'),
  runs: { [WED]: kept('19:11'), [DINNER]: kept('19:12') },
  people: { [WED]: kept('19:08'), [DINNER]: kept('19:10') },
};
const OFFLINE_TWO = from(day('19:14'), TWO_ON, { reads: FIVE_KEPT, order: 'listFirst' });
const LIST_BACK = from(day('19:15'), TWO_ON, {
  reads: { ...FIVE_KEPT, list: { kind: 'fresh' } },
  order: 'cuesFirst',
  ...AT_TABS,
});
const CUES_BACK = from(day('19:15'), TWO_ON, {
  reads: { ...FIVE_KEPT, runs: {} },
  order: 'together',
  ...AT_TABS,
});

const NO_RUNS = { runs: { [WED]: NEVER, [DINNER]: NEVER } };

export const STATES = {
  upcomingTab: saturday(),
  nextSteps: saturday(AT_STEPS),
  draftsTab: saturday({ tab: 'drafts' }),
  draftEnded: saturday(
    { tab: 'drafts', opensAt: { phone: 'end', upright: 'top', onItsSide: 'top' } },
    TWO_DRAFTS,
  ),
  pastTab: saturday({ tab: 'past' }),
  pastFirstTen: saturday({ tab: 'past', ...AT_END }),
  pastWhole: saturday({ tab: 'past', pastShown: 13, ...AT_END }),
  beforeFirstItem: from(day('17:20'), WEDDING_ON),
  waitingOnReplies: saturday({ tile: 'replied' }),
  searchVenue: saturday({ query: 'villa', ...AT_FIELD }),
  searchNames: saturday({ query: 'lucia' }),
  filterTop: saturday({ filterAt: openAt('top') }),
  filterTypes: saturday({ filters: filters({ types: TYPES }) }),
  filterHosts: saturday({ filters: SIX, filterAt: openAt('hosts') }),
  filterOneEach: saturday({
    filters: filters({ types: ['wedding'], hosts: ['Adaeze Okafor'] }),
    filterAt: openAt('top'),
  }),
  filterSummary: saturday({ filters: SIX }),
  nothingMatches: saturday({
    query: 'garden party',
    filters: filters({ types: ['wedding'] }),
  }),
  noConnection: saturday({
    reads: { ...FRESH, list: { kind: 'kept', at: Date.parse('2026-10-24T09:32:00+01:00') } },
  }),
  listLoading: saturday({ load: 'loading' }),
  listFailed: saturday({ load: 'failed' }),
  firstEvent: saturday({}, []),
  givenOne: saturday({ who: 'efe', can: EFE }, [weddingPlanned]),
  givenNone: saturday({ who: 'efe', can: EFE }, []),
  upcomingEmpty: saturday({}, pastOf(13)),
  upcomingDraft: saturday({}, ONE_DRAFT),
  draftsEmpty: saturday({ tab: 'drafts' }, NO_DRAFTS),
  pastEmpty: saturday({ tab: 'past' }, NOTHING_FINISHED),
  pausedRow: saturday(AT_STEPS, PAUSED),
  draftsViewed: saturday({ tab: 'drafts', who: 'efe', can: EFE }, TWO_DRAFTS),
  betweenDates: saturday({
    filters: filters({ when: { kind: 'between', from: '2026-10-31', to: '2026-11-05' } }),
    filterAt: { upright: 'when', onItsSide: 'when' },
  }),
  datesBackwards: saturday({
    filters: OCTOBER,
    filterAt: openAt('when'),
    typedDates: { from: '2026-11-15', to: '2026-10-31' },
  }),
  moreNotLoaded: saturday({ tab: 'past', moreFailed: true, ...AT_END }),
  withEnquiries: saturday({ enquiries: true }),
  nowAndNext: from(day('18:12'), WEDDING_ON),
  programmeDone: from(day('17:45', '2026-11-06'), WEDDING_ON),
  noProgramme: from(day('19:05', '2026-11-14'), OPEN_EVENING_ON),
  lastItem: from(day('17:05', '2026-11-06'), WEDDING_ON),
  programmeNotRead: from(day('18:12'), WEDDING_ON, { reads: { ...FRESH, ...NO_RUNS } }),
  memberOnly: from(day('18:12'), WEDDING_ON, { who: 'tomi', can: TOMI }),
  twoOn: from(day('19:10'), TWO_ON),
  rowNext: from(day('19:40'), TWO_ON, AT_TABS),
  twoNotRead: from(day('19:10'), TWO_ON, { reads: { ...FRESH, ...NO_RUNS }, ...AT_TABS }),
  cueKept: from(day('18:12'), WEDDING_ON, {
    reads: { ...FRESH, runs: { [WED]: kept('18:07') } },
  }),
  cueKeptOvernight: from(day('10:05', '2026-11-06'), WEDDING_ON, {
    reads: { ...FRESH, runs: { [WED]: kept('23:52') } },
  }),
  oneNotAnswering: from(day('19:10'), TWO_ON, {
    reads: { ...FRESH, runs: { [DINNER]: kept('19:06') } },
    ...AT_TABS,
  }),
  twoOnMovedUp: from(day('19:10'), TWO_ON, AT_TABS),
  offlineTwo: OFFLINE_TWO,
  offlineTwoMovedUp: { ...OFFLINE_TWO, ...MOVED_UP },
  listBack: LIST_BACK,
  cuesBack: CUES_BACK,
  searchAndFilter: saturday({ query: 'wedding', filters: filters({ types: TYPES }), ...AT_FIELD }),
  offlineTwoAtDinner: { ...OFFLINE_TWO, opensAt: anywhere({ row: DINNER }) },
  cuesBackMovedUp: { ...CUES_BACK, ...MOVED_UP },

  offlineCuesFirst: { ...OFFLINE_TWO, order: 'cuesFirst', ...MOVED_UP },
  goesOffline: from('2026-11-05T19:10:40Z', TWO_ON, { losesAfter: 15_000, ...MOVED_UP }),
  itemFinished: from('2026-11-05T19:34:40Z', TWO_ON, MOVED_UP),
  countKept: from(day('19:14'), TWO_ON, {
    reads: { ...FRESH, people: { [DINNER]: kept('19:10') } },
    ...AT_TABS,
  }),
  countKeptOvernight: from(day('10:05', '2026-11-06'), WEDDING_ON, {
    reads: {
      list: kept('23:40'),
      runs: { [WED]: kept('23:52') },
      people: { [WED]: kept('23:50') },
    },
  }),
  countKeptAtOne: from(day('01:05', '2026-11-06'), PAST_MIDNIGHT, {
    reads: { ...FRESH, people: { [DINNER]: kept('01:00', '2026-11-06') } },
    opensAt: anywhere({ row: DINNER }),
  }),
  countKeptSinceWednesday: from('2026-10-01T09:05:00+01:00', SINCE_WEDNESDAY, {
    reads: {
      list: kept('00:02', '2026-09-30'),
      runs: {
        [RETREAT]: kept('00:01', '2026-09-30'),
        [CONFERENCE]: kept('00:01', '2026-09-30'),
      },
      people: {
        [RETREAT]: kept('00:00', '2026-09-30'),
        [CONFERENCE]: kept('00:00', '2026-09-30'),
      },
    },
    opensAt: anywhere({ row: CONFERENCE }),
  }),
  countNotRead: from(day('19:10'), TWO_ON, {
    reads: { ...FRESH, people: { [DINNER]: NEVER } },
    ...AT_TABS,
  }),
  nobodyComing: from(day('19:10'), NOBODY_COMING, AT_TABS),
  searchLive: from(day('19:10'), TWO_ON, { query: 'halden', ...AT_FIELD }),
  morePast: saturday({ tab: 'past', ...AT_END }, [...NOTHING_FINISHED, ...pastOf(23)]),
  oneMorePast: saturday({ tab: 'past', ...AT_END }, [...NOTHING_FINISHED, ...pastOf(11)]),
  moreFailsOnce: saturday({ tab: 'past', moreFails: 1, ...AT_END }),
  twoDraftsWait: saturday({}, DRAFTS_ONLY),
  pausedLead: saturday({}, PAUSED_FIRST),
  pausedViewed: saturday({ who: 'efe', can: EFE }, PAUSED_FIRST),
  resumeFailsOnce: saturday({ resumeFails: 1 }, PAUSED_FIRST),
  nobodyReplied: saturday({}, NOBODY_REPLIED),
  starting: from('2026-11-05T16:59:40Z', WEDDING_ON),
  ending: from('2026-11-07T14:59:40Z', WEDDING_ON),
  midnight: from('2026-10-24T23:59:40+01:00', PLANNING),
  longest: from(day('18:55'), CROWDED),
  longestOffline: from(day('10:05', '2026-11-06'), CROWDED, {
    reads: {
      list: kept('23:40'),
      runs: { [WED]: kept('23:52') },
      people: { [WED]: kept('23:50') },
    },
  }),
} satisfies Record<string, Start>;

export type StateName = keyof typeof STATES;

export const isStateName = (name: string | undefined): name is StateName =>
  name != null && Object.hasOwn(STATES, name);

export const startOf = (name: StateName): Start => STATES[name];
