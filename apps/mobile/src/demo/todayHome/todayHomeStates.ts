import type { Place } from '../OrgSwitcherModel.ts';
import {
  CROWDED,
  type HomeEvent,
  LAST_DAY_DUE,
  LAST_DAY_LIVE,
  LEAD_ENDS,
  LONG_CUE,
  MANY_DUE,
  ONE_LATER,
  OPEN_EVENING,
  PLANNING,
  QUIET,
  THREE_LIVE,
  TWO_LIVE,
  TWO_LIVE_LONG,
  WEDDING_FRIDAY,
  WEDDING_NIGHT,
  eveningRun,
  weddingDay,
} from './todayHomeSample.ts';

/** Where the page stands as a state opens: at its top, with a phone's week or an iPad's cards at the top of the room, or at its end. */
export type OpensAt = 'top' | 'week' | 'cards' | 'end';
export type Held = 'phone' | 'upright' | 'onItsSide';

export interface Start {
  /** The hour where the events are. The demo's clock runs on from it. */
  at: string;
  events: readonly HomeEvent[];
  opensAt: Record<Held, OpensAt>;
  /** When the page was last read, for a phone with no connection. */
  asOf: string | null;
  who: { name: string; role: Place['role'] };
}

const HOST = { name: 'Folake', role: 'Owner' } as const;

const from = (at: string, events: readonly HomeEvent[], rest: Partial<Start> = {}): Start => ({
  at,
  events,
  opensAt: { phone: 'top', upright: 'top', onItsSide: 'top' },
  asOf: null,
  who: HOST,
  ...rest,
});

const FOLDED = { opensAt: { phone: 'week', upright: 'cards', onItsSide: 'cards' } } as const;
const AT_WEEK = { opensAt: { phone: 'week', upright: 'top', onItsSide: 'top' } } as const;

const ON = eveningRun([['18:00']]);
const LONG = eveningRun([['18:00']], { '18:00': LONG_CUE });
const LATE = eveningRun([['18:00', '19:00'], ['19:30', '20:04'], ['20:04']]);
const BETWEEN = eveningRun([['18:00', '19:00']]);

export const STATES = {
  planning: from('2026-10-24T09:41:00+01:00', PLANNING),
  planningAfternoon: from('2026-10-24T14:05:00+01:00', PLANNING, {
    opensAt: { phone: 'week', upright: 'top', onItsSide: 'end' },
  }),
  planningNight: from('2026-10-24T23:40:00+01:00', PLANNING),
  eventDay: from('2026-11-05T09:41:00Z', weddingDay(0, eveningRun([]))),
  manyDue: from('2026-10-24T09:41:00+01:00', MANY_DUE),
  oneLater: from('2026-10-24T09:41:00+01:00', ONE_LATER),
  quiet: from('2026-10-24T09:41:00+01:00', QUIET),
  first: from('2026-10-24T09:41:00+01:00', []),
  live: from('2026-11-05T18:12:00Z', weddingDay(41, ON)),
  late: from('2026-11-05T20:42:00Z', weddingDay(109, LATE)),
  longCue: from('2026-11-05T18:12:00Z', weddingDay(41, LONG)),
  between: from('2026-11-05T19:10:00Z', weddingDay(96, BETWEEN)),
  beforeFirst: from('2026-11-05T17:20:00Z', weddingDay(0, eveningRun([]))),
  allDone: from('2026-11-06T17:45:00Z', WEDDING_FRIDAY),
  foldedNow: from('2026-11-05T18:12:00Z', weddingDay(41, ON), FOLDED),
  foldedLong: from('2026-11-05T18:12:00Z', weddingDay(41, LONG), FOLDED),
  foldedNext: from('2026-11-05T19:10:00Z', weddingDay(96, BETWEEN), FOLDED),
  oneDay: from('2026-11-14T19:05:00Z', OPEN_EVENING),
  firstMember: from('2026-10-24T09:41:00+01:00', [], { who: { name: 'Efe', role: 'Member' } }),
  weekLine: from('2026-11-15T09:41:00Z', OPEN_EVENING),
  offline: from('2026-11-05T18:12:00Z', weddingDay(41, ON), { asOf: '2026-11-05T18:07:00Z' }),
  arriving: from('2026-11-05T17:45:00Z', weddingDay(12, eveningRun([]))),
  oneDayEnded: from('2026-11-14T21:20:00Z', OPEN_EVENING, AT_WEEK),
  lastDayEnded: from('2026-11-07T15:20:00Z', weddingDay(118), AT_WEEK),
  lastDayDue: from('2026-11-07T15:20:00Z', LAST_DAY_DUE, AT_WEEK),
  lastDayLive: from('2026-11-07T15:20:00Z', LAST_DAY_LIVE, AT_WEEK),
  crowded: from('2026-11-05T18:12:00Z', CROWDED),
  crowdedFolded: from('2026-11-05T18:12:00Z', CROWDED, FOLDED),
  midnight: from('2026-10-24T23:59:40+01:00', PLANNING),
  midnightEnded: from('2026-11-14T23:59:40Z', OPEN_EVENING, AT_WEEK),
  ending: from('2026-11-07T14:59:40Z', weddingDay(118)),
  starting: from('2026-11-05T16:59:40Z', weddingDay(0, eveningRun([]))),
  twoLive: from('2026-11-05T18:12:00Z', TWO_LIVE),
  twoLiveLong: from('2026-11-05T18:12:00Z', TWO_LIVE_LONG),
  twoLiveOffline: from('2026-11-05T18:12:00Z', TWO_LIVE, { asOf: '2026-11-05T18:07:00Z' }),
  threeLive: from('2026-11-05T18:12:00Z', THREE_LIVE),
  otherEnding: from('2026-11-05T20:59:40Z', TWO_LIVE),
  leadEnding: from('2026-11-05T20:59:40Z', LEAD_ENDS),
  nextTomorrow: from('2026-11-05T23:40:00Z', WEDDING_NIGHT),
} satisfies Record<string, Start>;

export type StateName = keyof typeof STATES;

export function isStateName(name: string | undefined): name is StateName {
  return name != null && Object.hasOwn(STATES, name);
}

export const stateNamed = (name: string | undefined): StateName =>
  isStateName(name) ? name : 'planning';
