import type { EventType } from '@soirely/domain';

import type { Seat } from '../guestPage/guestPageRules.ts';
import type { GuestCounts } from '../overviewStages/overviewStagesSample.ts';
import {
  type Guest,
  type GuestState,
  STATES,
  type Standing,
  asDraft,
  byName,
  standingOf,
  stateOf,
} from './guestListRules.ts';
import {
  DRAWN,
  FILLER_GROUPS,
  GROUPS,
  NAMES,
  type Named,
  asGuest,
  needsAt,
} from './guestListSample.ts';

const NOBODY: GuestCounts = {
  list: 0,
  companions: 0,
  invited: 0,
  coming: 0,
  maybe: 0,
  noReply: 0,
  held: 0,
  heldNoReply: 0,
  notComing: 0,
};

/** What a list comes to, in people: the figures Events, the Overview and People show for its event. */
export function peopleOf(guests: readonly Guest[]): GuestCounts {
  const counts = { ...NOBODY };
  const add = (standing: Standing) => {
    counts.list += 1;
    if (standing === 'notYetInvited') return;
    counts.invited += 1;
    counts[standing] += 1;
  };
  for (const guest of guests) {
    const state = stateOf(guest);
    add(state);
    counts.companions += guest.companions.length;
    if (state === 'noReply') counts.heldNoReply += guest.companions.length;
    guest.companions.forEach((one) => add(standingOf(guest, one)));
  }

  return counts;
}

/** The same without the companions: the long list's event counts its guests, as its boards do. */
export function guestsAlone(guests: readonly Guest[]): GuestCounts {
  return peopleOf(guests.map((guest) => ({ ...guest, companions: [] })));
}

/** Who the bell's Guest replies row is about: 3 coming, 1 not coming and 1 changed, as `CHANGES` has them. */
export const REPLIED: ReadonlySet<string> = new Set([
  'Lucía Ortega',
  'Inês Duarte',
  'Amaka Eze',
  'Camille Dubois',
  'Alhaji Musa Bello',
]);

const AT_A_TABLE = 8;

/** Who sits where, for an event with some of those coming still to seat: the guests the boards draw, who are drawn without a seat, are the first of them. */
export function seatsFrom(guests: readonly Guest[], unseated: number): ReadonlyMap<string, Seat> {
  const nth = ({ id }: Guest) => Number(id.slice(id.lastIndexOf('g') + 1));
  const seated = guests
    .filter((guest) => stateOf(guest) === 'coming')
    .sort((a, b) => nth(a) - nth(b))
    .slice(unseated);

  return new Map(
    seated.map(({ id }, at) => [
      id,
      {
        table: `Table ${Math.floor(at / AT_A_TABLE) + 1}`,
        seat: (at % AT_A_TABLE) + 1,
        section: null,
      },
    ]),
  );
}

/** Shares no factor with the count of names, so every name comes once, far from the one before it in the alphabet. */
const STEP = 577;
/** Past every name a wedding of 156 takes, so that two events of one day do not share their guests. */
const OTHERS_FROM = 200;
const OTHER_GROUPS = [GROUPS.work, null, null] as const;
const HOLDS: readonly GuestState[] = ['maybe', 'noReply', 'notComing', 'notYetInvited', 'coming'];

export interface Asked {
  id: string;
  type: EventType;
  counts: GuestCounts;
  without: ReadonlySet<string>;
}

interface Placed {
  one: Named;
  state: GuestState;
  drawn: GuestState | null;
}

/** An event's list, made from its counts: the boards' guests with the replies they are drawn with as far as these go, then others. Nobody said Coming has a companion, so Coming is one figure in guests and in people. */
export function guestsFrom({ id, type, counts, without }: Asked): readonly Guest[] {
  const wedding = type === 'wedding';
  const free = counts.companions - counts.held;
  const wanted: Record<GuestState, number> = {
    coming: counts.coming,
    maybe: counts.maybe,
    noReply: counts.noReply,
    notComing: counts.notComing,
    notYetInvited: counts.list - counts.invited - free,
  };
  const named = STATES.map((state) => ({
    state,
    ones: wedding ? DRAWN[state].filter((one) => !without.has(one.name)) : [],
  }));
  const left = named.flatMap(({ state, ones }) =>
    ones.slice(wanted[state]).map((one) => ({ one, drawn: state })),
  );
  const taken = new Set([...without, ...named.flatMap(({ ones }) => ones.map((one) => one.name))]);
  const groups = wedding ? FILLER_GROUPS : OTHER_GROUPS;
  let nth = wedding ? 0 : OTHERS_FROM;
  const another = (): { one: Named; drawn: GuestState | null } => {
    const spare = left.shift();
    if (spare != null) return spare;
    let name: string | undefined;
    do {
      name = NAMES[(nth * STEP) % NAMES.length];
      nth += 1;
    } while (name != null && taken.has(name));
    if (name == null) throw new Error('there are no names to fill the list from');
    const group = groups[nth % groups.length];

    return { one: { name, ...(group == null ? {} : { group }), ...needsAt(nth) }, drawn: null };
  };

  const placed: Placed[] = named.flatMap(({ state, ones }) => [
    ...ones.slice(0, wanted[state]).map((one) => ({ one, state, drawn: state })),
    ...Array.from({ length: Math.max(0, wanted[state] - ones.length) }, () => ({
      state,
      ...another(),
    })),
  ]);
  const accompanied = bringing(placed, counts, free);
  const guests = placed.map(({ one, state }, at) =>
    asGuest(
      {
        ...one,
        companions: accompanied.has(at) ? [one.companions?.[0] ?? null] : [],
        changed: REPLIED.has(one.name),
      },
      `${id}.g${at + 1}`,
      state,
    ),
  );

  return byName(counts.invited === 0 ? asDraft(guests) : guests);
}

/** Who brings the companions, one each: those drawn with one first. The held come with a guest who owes an answer or gave another; the rest with a guest not invited yet. */
function bringing(
  placed: readonly Placed[],
  { held, heldNoReply }: GuestCounts,
  free: number,
): ReadonlySet<number> {
  const order = placed
    .map((one, at) => ({ ...one, at }))
    .sort((a, b) => rankOf(a) - rankOf(b) || a.at - b.at);
  const first = (count: number, ...states: readonly GuestState[]) =>
    order
      .filter(({ state }) => states.includes(state))
      .slice(0, count)
      .map(({ at }) => at);

  return new Set([
    ...first(heldNoReply, 'noReply'),
    ...first(held - heldNoReply, 'maybe', 'notComing'),
    ...first(free, 'notYetInvited'),
  ]);
}

function rankOf({ one, drawn }: Placed): number {
  if (drawn == null) return HOLDS.length * 2;
  const rank = HOLDS.indexOf(drawn);

  return (one.companions ?? []).length > 0 ? rank : rank + HOLDS.length;
}
