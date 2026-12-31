import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import type { WaitingParty } from '@soirely/domain';

import { type ListRow, tabRows } from '../../kit/seatingList.ts';
import { type Floor, hereIn } from './seatingRoomFlow.ts';
import { type Tray, findGuests, trayOf } from './seatingRoomRules.ts';
import { GROUP_ORDER } from './seatingRoomSample.ts';
import { rowsOf } from './seatingRoomRows.ts';
import { type Speech, nobodyFound, story } from './seatingRoomWords.ts';

export type Item =
  | { kind: 'result'; key: string; side: 'seated' | 'waiting'; count: number; last: boolean }
  | { kind: 'found'; key: string; guest: SeatingGuest; ends: boolean }
  | { kind: 'party'; key: string; party: WaitingParty; last: boolean }
  | { kind: 'nobody'; key: string; widens: boolean }
  | { kind: 'everyone'; key: string; last: boolean }
  | { kind: 'tabs'; key: string }
  | { kind: 'place'; key: string; row: ListRow; first: boolean; last: boolean }
  | { kind: 'tabEmpty'; key: string; last: boolean }
  | { kind: 'add'; key: string }
  | { kind: 'noTables'; key: string };

export interface List {
  here: readonly SeatingGuest[];
  tray: Tray;
  rows: readonly ListRow[];
  held: ReadonlyMap<string, number>;
  items: Item[];
  tabsAt: number;
}

export function heldChairs(plan: SeatingPlan): Map<string, number> {
  const held = new Map<string, number>();
  for (const { seat, fullName } of plan.guests)
    if (seat != null && fullName == null) held.set(seat.id, (held.get(seat.id) ?? 0) + 1);

  return held;
}

export function trayItems(plan: SeatingPlan, { filter }: Floor, tray: Tray): Item[] {
  const found = findGuests(plan, filter.search, filter.unsure);
  const parties = (list: readonly WaitingParty[]): Item[] =>
    list.map((party, index) => ({
      kind: 'party',
      key: party.lead.id,
      party,
      last: index === list.length - 1,
    }));
  if (found == null) {
    const rows = parties(tray.parties);

    return tray.coming > 0
      ? rows
      : [{ kind: 'everyone', key: 'everyone', last: rows.length === 0 }, ...rows];
  }
  const none = found.seated.length === 0 && found.waiting.length === 0;

  return [
    { kind: 'result', key: 'seated', side: 'seated', count: found.seated.length, last: false },
    ...found.seated.map((guest, index): Item => ({
      kind: 'found',
      key: guest.id,
      guest,
      ends: index === found.seated.length - 1,
    })),
    {
      kind: 'result',
      key: 'waiting',
      side: 'waiting',
      count: found.waitingPeople,
      last: found.waiting.length === 0 && !none,
    },
    ...parties(found.waiting),
    ...(none ? [{ kind: 'nobody', key: 'nobody', widens: !filter.unsure } as const] : []),
  ];
}

function placeItems(rows: readonly ListRow[], { tab, may }: Floor): Item[] {
  if (rows.length === 0) return [{ kind: 'noTables', key: 'noTables' }];
  const shown = tabRows(rows, tab);
  const adds = may.manageSeating && tab !== 'full';
  const places = shown.map((row, index): Item => ({
    kind: 'place',
    key: row.id,
    row,
    first: index === 0,
    last: !adds && index === shown.length - 1,
  }));

  return [
    { kind: 'tabs', key: 'tabs' },
    ...(places.length > 0 ? places : [{ kind: 'tabEmpty', key: 'tabEmpty', last: !adds } as const]),
    ...(adds ? [{ kind: 'add', key: 'add' } as const] : []),
  ];
}

/** Everything under the room's picture as one list, so a plan of 1,000 guests draws only what is in sight. */
export function listOf(plan: SeatingPlan, floor: Floor): List {
  const tray = trayOf(plan, floor.filter, GROUP_ORDER);
  const rows = rowsOf(plan);
  const above = floor.tray ? trayItems(plan, floor, tray) : [];

  return {
    here: hereIn(floor),
    tray,
    rows,
    held: heldChairs(plan),
    items: [...above, ...placeItems(rows, floor)],
    tabsAt: above.length,
  };
}

export const keyOf = (item: Item) => `${item.kind}.${item.key}`;

/** What a search found, as it is read out. */
export function resultWords(t: Speech['t'], items: readonly Item[]): string | null {
  const said = items.flatMap((item) =>
    item.kind === 'result'
      ? [story(t, item.side === 'seated' ? 'seatedGroup' : 'notSeatedGroup', { count: item.count })]
      : item.kind === 'nobody'
        ? [nobodyFound(t, item.widens)]
        : [],
  );

  return said.length === 0 ? null : said.join('. ');
}

/** The first heading with somebody under it, by its key. */
export function answerOf(items: readonly Item[]): string | null {
  const answer = items.find((item) => item.kind === 'result' && item.count > 0);

  return answer == null ? null : keyOf(answer);
}

export const FOLDED = 'tray';
export const HERE_FIRST = 'here';
export const ACTION = 'action';

/** The first row or card of the list, by its key: with nobody's row out, the folded tray. A plan with no table has what can be done about it. */
export function firstOf(items: readonly Item[], { tray }: Floor): string {
  const first = items.find(({ kind }) => kind !== 'result' && kind !== 'tabs' && kind !== 'add');
  if (first == null || first.kind === 'noTables') return ACTION;

  return tray ? keyOf(first) : FOLDED;
}
