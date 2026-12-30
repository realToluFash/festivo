import type { Place } from '../OrgSwitcherModel.ts';
import {
  type HomeEvent,
  LAST_DAY_DUE,
  LONG_CUE,
  MANY_DUE,
  ONE_LATER,
  OPEN_EVENING,
  PLANNING,
  QUIET,
  TWO_LIVE,
  WEDDING_FRIDAY,
  WEDDING_NIGHT,
  eveningRun,
  weddingDay,
} from './todayHomeSample.ts';

export type OpensAt = 'top' | 'needs' | 'week';

export interface Start {
  /** The hour where the events are. The demo's clock runs on from it. */
  at: string;
  events: readonly HomeEvent[];
  opensAt: OpensAt;
  /** When the page was last read, for a phone with no connection. */
  asOf: string | null;
  who: { name: string; role: Place['role'] };
}

const HOST = { name: 'Folake', role: 'Owner' } as const;

const from = (at: string, events: readonly HomeEvent[], rest: Partial<Start> = {}): Start => ({
  at,
  events,
  opensAt: 'top',
  asOf: null,
  who: HOST,
  ...rest,
});

const ON = eveningRun([['18:00']]);
const LONG = eveningRun([['18:00']], { '18:00': LONG_CUE });
const LATE = eveningRun([['18:00', '19:00'], ['19:30', '20:04'], ['20:04']]);
const BETWEEN = eveningRun([['18:00', '19:00']]);

export const STATES = {
  planning: from('2026-10-24T09:41:00+01:00', PLANNING),
  planningAfternoon: from('2026-10-24T14:05:00+01:00', PLANNING, { opensAt: 'week' }),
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
  foldedNow: from('2026-11-05T18:12:00Z', weddingDay(41, ON), { opensAt: 'week' }),
  foldedLong: from('2026-11-05T18:12:00Z', weddingDay(41, LONG), { opensAt: 'week' }),
  foldedNext: from('2026-11-05T19:10:00Z', weddingDay(96, BETWEEN), { opensAt: 'week' }),
  oneDay: from('2026-11-14T19:05:00Z', OPEN_EVENING),
  firstMember: from('2026-10-24T09:41:00+01:00', [], { who: { name: 'Efe', role: 'Member' } }),
  weekLine: from('2026-11-15T09:41:00Z', OPEN_EVENING),
  offline: from('2026-11-05T18:12:00Z', weddingDay(41, ON), { asOf: '2026-11-05T18:07:00Z' }),
  arriving: from('2026-11-05T17:45:00Z', weddingDay(12, eveningRun([]))),
  oneDayEnded: from('2026-11-14T21:20:00Z', OPEN_EVENING, { opensAt: 'week' }),
  lastDayEnded: from('2026-11-07T15:20:00Z', weddingDay(118), { opensAt: 'week' }),
  lastDayDue: from('2026-11-07T15:20:00Z', LAST_DAY_DUE, { opensAt: 'week' }),
  midnight: from('2026-10-24T23:59:40+01:00', PLANNING),
  midnightEnded: from('2026-11-14T23:59:40Z', OPEN_EVENING, { opensAt: 'week' }),
  ending: from('2026-11-07T14:59:40Z', weddingDay(118)),
  starting: from('2026-11-05T16:59:40Z', weddingDay(0, eveningRun([]))),
  twoLive: from('2026-11-05T18:12:00Z', TWO_LIVE),
  nextTomorrow: from('2026-11-05T23:40:00Z', WEDDING_NIGHT),
} satisfies Record<string, Start>;

export type StateName = keyof typeof STATES;

export function isStateName(name: string | undefined): name is StateName {
  return name != null && Object.hasOwn(STATES, name);
}

export const stateNamed = (name: string | undefined): StateName =>
  isStateName(name) ? name : 'planning';
