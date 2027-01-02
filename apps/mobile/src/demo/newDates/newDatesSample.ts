import {
  type Guest,
  type Member,
  type Stage,
  type StartDates,
  byName,
} from '../guestList/guestListRules.ts';
import { GROUPS, type Named, asGuest } from '../guestList/guestListSample.ts';
import { longListAt } from '../guestList/longList.ts';
import type { Seen } from '../overviewStages/overviewStagesVisit.ts';

type Row = readonly [Named, Guest['reply'], Guest['dates']?];

/** Who says yes to the new dates while the page is open. */
export const ANSWERS = 'Alhaji Musa Bello';

const { bride, work } = GROUPS;
const MUSA: Named = { name: ANSWERS, group: bride, needs: ['Halal'], companions: [null] };
const AMAKA: Named = { name: 'Amaka Eze', group: bride };
const CAMILLE: Named = { name: 'Camille Dubois', group: work };
const EMEKA: Named = {
  name: 'Dr Emeka Nwosu',
  group: bride,
  allergies: ['Peanuts', 'Tree nuts'],
  companions: ['Adanna Nwosu'],
};
const JAMES: Named = { name: 'James Whitfield' };
const PRIYA: Named = { name: 'Priya Shah' };

/** The story's own example: 5 people coming, 2 parties confirmed, one waiting to answer and one not asked. */
const EXAMPLE: readonly Row[] = [
  [MUSA, 'coming', 'asked'],
  [AMAKA, 'coming', 'agreed'],
  [CAMILLE, 'notComing'],
  [EMEKA, 'noReply'],
  [JAMES, 'coming', 'notAsked'],
  [PRIYA, 'coming', 'agreed'],
];

const BEFORE: readonly Row[] = [
  [MUSA, 'coming'],
  [AMAKA, 'coming'],
  [CAMILLE, 'coming'],
  [EMEKA, 'noReply'],
  [JAMES, 'coming'],
  [PRIYA, 'noReply'],
];

const MORE: readonly Row[] = [
  [{ name: 'Ifeoma Nwosu', group: bride }, 'coming', 'asked'],
  [{ name: 'Chief Mrs Folasade Okonkwo-Williams', group: bride }, 'coming', 'asked'],
  [{ name: 'Zoë Martin', group: work, companions: [null] }, 'coming', 'notAsked'],
];

const OTHER: readonly Row[] = [
  [
    { name: 'Hajiya Rabi Sule', group: bride, needs: ['Halal'], companions: [null] },
    'coming',
    'asked',
  ],
  [{ name: 'Bisi Alade', group: bride }, 'coming', 'agreed'],
  [CAMILLE, 'notComing'],
  [EMEKA, 'noReply'],
  [{ name: 'Tom Hughes' }, 'coming', 'notAsked'],
  [PRIYA, 'coming', 'agreed'],
];

const ROWS: Record<StartDates, readonly Row[]> = {
  asked: EXAMPLE,
  answer: EXAMPLE,
  oneDay: EXAMPLE,
  many: [...EXAMPLE, ...MORE],
  all: EXAMPLE.map(([one, reply, dates]) => [one, reply, dates == null ? dates : 'agreed']),
  nobody: EXAMPLE.map(([one, reply]) => [one, reply === 'coming' ? 'notComing' : reply]),
  notAsked: BEFORE,
  other: OTHER,
};

export function newDatesGuests(dates: StartDates): readonly Guest[] {
  return byName(
    ROWS[dates].map(([one, reply, agreed], at) => ({
      ...asGuest(one, `nd${at + 1}`, reply),
      ...(agreed != null && { dates: agreed }),
    })),
  );
}

/** The wedding whose last day moved from Saturday to Sunday, two days before it, or a second one on the same dates. */
export function newDatesAt(
  dates: StartDates,
  stage: Stage,
  member: Member,
  offlineAsOf: string | null = null,
): Seen {
  const seen = longListAt(stage, member, offlineAsOf);
  const other = dates === 'other';

  return {
    ...seen,
    told: {
      ...seen.told,
      now: '2026-11-03T09:41:00Z',
      event: {
        ...seen.told.event,
        id: `guest-list-new-dates-${dates}`,
        name: other ? 'Zainab & Kola’s wedding' : 'Adaeze & Tunde’s wedding',
        hosts: other ? ['Zainab & Kola'] : ['Adaeze & Tunde'],
        startsAt: '2026-11-05T18:00:00Z',
        endsAt: dates === 'oneDay' ? '2026-11-05T23:00:00Z' : '2026-11-08T15:00:00Z',
      },
    },
  };
}
