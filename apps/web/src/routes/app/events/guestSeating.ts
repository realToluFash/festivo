import type {
  AssignUndone,
  Guest,
  SeatingChair,
  SeatingMove,
  SeatingPlan,
  TableAssigned,
} from '@soirely/api-client';
import { type ListView, type ViewRow, companionShown, listFormat } from '@soirely/domain';
import { type TFunction } from 'i18next';

import { currentLocale } from '../../../i18n/index.ts';
import { freeAt, guestOf } from './seatingGuests.ts';

/** The list reads the plan only once it has somewhere to sit (sc-4025). */
export function hasPlaces(plan: SeatingPlan): boolean {
  return plan.tables.length + plan.rows.length + plan.singleSeats.length > 0;
}

function naturally(a: string, b: string): number {
  return a.localeCompare(b, currentLocale(), { numeric: true, sensitivity: 'base' });
}

function joined(words: string[]): string {
  return listFormat(currentLocale(), { style: 'long', type: 'conjunction' }).format(words);
}

function placeOf(plan: SeatingPlan, chair: SeatingChair) {
  const places =
    chair.kind === 'table' ? plan.tables : chair.kind === 'row' ? plan.rows : plan.singleSeats;

  return places.find((one) => one.id === chair.id) ?? null;
}

export function placeName(t: TFunction, plan: SeatingPlan, chair: SeatingChair): string {
  const place = placeOf(plan, chair);

  if (place == null) return t('guestSeating.noSeat');

  return 'label' in place ? t('seating.rowName', { label: place.label }) : place.name;
}

export function seatCell(t: TFunction, plan: SeatingPlan, chair: SeatingChair | null): string {
  if (chair == null) return t('guestSeating.noSeat');
  const place = placeOf(plan, chair);

  return place != null && 'label' in place
    ? t('guestSeating.rowSeat', { label: place.label, seat: chair.seat })
    : placeName(t, plan, chair);
}

export function seatLong(t: TFunction, plan: SeatingPlan, chair: SeatingChair): string {
  const words = seatCell(t, plan, chair);
  const place = chair.kind === 'row' ? null : placeOf(plan, chair);
  const section = plan.sections.find((one) => one.id === place?.sectionId);

  return section == null ? words : `${words} · ${section.name}`;
}

export function chairOfGuest(plan: SeatingPlan, id: string): SeatingChair | null {
  return guestOf(plan, id)?.seat ?? null;
}

const KIND_ORDER = { table: 0, row: 1, seat: 2 } as const;

/** Table name in natural order, then chair; without a seat last. */
export function byChair(t: TFunction, plan: SeatingPlan) {
  return (a: string, b: string): number => {
    const one = chairOfGuest(plan, a);
    const two = chairOfGuest(plan, b);

    if (one == null || two == null) return Number(one == null) - Number(two == null);

    return (
      KIND_ORDER[one.kind] - KIND_ORDER[two.kind] ||
      naturally(placeName(t, plan, one), placeName(t, plan, two)) ||
      one.seat - two.seat
    );
  };
}

/** The view narrowed to parties with someone Unseated, then sorted by table with each guest's companions kept under them. */
export function seatedView(
  view: ListView,
  shown: number,
  only: ReadonlySet<string> | null,
  order: ((a: string, b: string) => number) | null,
): { view: ListView; shown: number } {
  if (only == null && order == null) return { view, shown };
  const kept = (rows: ViewRow[]) =>
    only == null ? rows : rows.filter((row) => only.has(row.person.guest.id));
  const narrowed: ListView =
    view.kind === 'rows'
      ? { kind: 'rows', rows: kept(view.rows) }
      : {
          kind: 'groups',
          groups: view.groups
            .map((group) => {
              const rows = kept(group.rows);

              return only == null
                ? group
                : { ...group, rows, count: rows.filter((row) => !row.indent).length };
            })
            .filter((group) => group.rows.length > 0),
        };
  const rows =
    narrowed.kind === 'rows' ? narrowed.rows : narrowed.groups.flatMap((group) => group.rows);
  const count = only == null ? shown : rows.length;

  if (order == null) return { view: narrowed, shown: count };
  const parties = grouped(rows, (row) => row.person.guest.id).sort((a, b) =>
    order(a[0]?.person.id ?? '', b[0]?.person.id ?? ''),
  );

  return { view: { kind: 'rows', rows: parties.flat() }, shown: count };
}

export interface TableOption {
  id: string;
  name: string;
  section: string | null;
  free: number;
}

function folded(words: string): string {
  return words
    .normalize('NFD')
    .replaceAll(/\p{Mn}/gu, '')
    .toLocaleLowerCase()
    .trim();
}

export function tableOptions(plan: SeatingPlan, typed: string): TableOption[] {
  const q = folded(typed);

  return plan.tables
    .map((table) => ({
      id: table.id,
      name: table.name,
      section: plan.sections.find((one) => one.id === table.sectionId)?.name ?? null,
      free: freeAt(plan, table),
    }))
    .filter(
      (one) =>
        one.free > 0 && (folded(one.name).includes(q) || folded(one.section ?? '').includes(q)),
    )
    .sort((a, b) => naturally(a.name, b.name));
}

export function nameOf(t: TFunction, guests: readonly Guest[], id: string): string {
  for (const guest of guests) {
    if (guest.id === id) return guest.fullName;
    const names = guest.companions.map((one) => one.fullName);
    const at = guest.companions.findIndex((one) => one.id === id);

    if (at >= 0) return companionShown(t, guest.fullName, names, at);
  }

  return '';
}

/** One person by full name alone; more as the guest's party with its size. */
function partyName(t: TFunction, name: string, size: number): string {
  return size === 1 ? name : t('guestSeating.party', { name, count: size });
}

function partyOf(plan: SeatingPlan, id: string) {
  return plan.guests.filter((one) => one.id === id || one.leadId === id);
}

export function goingLine(
  t: TFunction,
  guests: readonly Guest[],
  order: readonly string[],
): string {
  const chosen = guests.filter((one) => order.includes(one.id));
  const companions = chosen.reduce((sum, one) => sum + one.companions.length, 0);
  const named = t('guestSeating.guests', { count: chosen.length });
  const people = t('guestSeating.people', { count: chosen.length + companions });

  return companions === 0
    ? t('guestSeating.going', { guests: named, people })
    : t('guestSeating.goingWith', {
        guests: named,
        companions: t('guestSeating.companions', { count: companions }),
        people,
      });
}

export function preview(
  t: TFunction,
  guests: readonly Guest[],
  plan: SeatingPlan,
  order: readonly string[],
  tableId: string,
): { moving: string[]; need: number } {
  const moving: string[] = [];
  let need = 0;

  for (const id of order) {
    const going = partyOf(plan, id).filter((one) => one.seat?.id !== tableId);
    const seated = going.filter((one) => one.seat != null);

    need += going.length;
    if (going.length > 1 && seated.length === going.length)
      moving.push(partyName(t, nameOf(t, guests, id), going.length));
    else moving.push(...seated.map((one) => nameOf(t, guests, one.id)));
  }

  return { moving, need };
}

export interface SeatedResult {
  tone: 'done' | 'held';
  words: string[];
}

function grouped<T>(items: readonly T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();

  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);

  return [...groups.values()];
}

export function assignedResult(
  t: TFunction,
  guests: readonly Guest[],
  before: SeatingPlan,
  table: string,
  answer: TableAssigned,
): SeatedResult {
  const moved = grouped(
    answer.moves.flatMap((move) =>
      move.from == null
        ? []
        : [{ id: move.guestId, from: placeName(t, before, move.from), at: move.from.id }],
    ),
    (one) => one.at,
  );
  const left = (parties: TableAssigned['noRoom']) =>
    joined(parties.map((one) => partyName(t, nameOf(t, guests, one.guestId), one.size)));

  return {
    tone: answer.noRoom.length + answer.notComing.length > 0 ? 'held' : 'done',
    words: [
      answer.moves.length === 0
        ? t('guestSeating.nobodySeated', { table })
        : t('guestSeating.seated', { count: answer.moves.length, table }),
      ...moved.map((group) =>
        t('guestSeating.moved', {
          count: group.length,
          table: group[0]?.from ?? '',
          names: joined(group.map((one) => nameOf(t, guests, one.id))),
        }),
      ),
      ...(answer.noRoom.length > 0
        ? [t('guestSeating.noRoom', { names: left(answer.noRoom) })]
        : []),
      ...(answer.notComing.length > 0
        ? [t('guestSeating.notComing', { names: left(answer.notComing) })]
        : []),
      ...(answer.filledUp ? [t('guestSeating.filledUp', { table })] : []),
    ],
  };
}

export function undoneResult(
  t: TFunction,
  guests: readonly Guest[],
  before: SeatingPlan,
  after: SeatingPlan,
  moves: readonly SeatingMove[],
  answer: AssignUndone,
): SeatedResult {
  const stays = grouped(
    moves.flatMap((move) =>
      move.from == null || move.to == null || !answer.stayed.includes(move.guestId)
        ? []
        : [{ id: move.guestId, from: move.from, to: move.to }],
    ),
    (one) => `${one.from.id} ${one.to.id}`,
  );

  return {
    tone: stays.length > 0 ? 'held' : 'done',
    words: [
      t('guestSeating.undone', { count: answer.moves.length }),
      ...stays.flatMap((group) => {
        const first = group[0];

        return first == null
          ? []
          : [
              t('guestSeating.stays', {
                count: group.length,
                names: joined(group.map((one) => nameOf(t, guests, one.id))),
                at: placeName(t, after, first.to),
                from: placeName(t, before, first.from),
              }),
            ];
      }),
    ],
  };
}

/** A colleague's change that seated one named guest at another place, as the bar says it; anything else they changed is told by the plan alone. */
export interface ColleagueMove {
  words: string;
}

function placeKey(chair: SeatingChair | null): string | null {
  return chair == null ? null : `${chair.kind}:${chair.id}`;
}

export function colleagueMove(
  t: TFunction,
  before: SeatingPlan,
  after: SeatingPlan,
  who: string,
): ColleagueMove | null {
  const moved = after.guests.filter((guest) => {
    const was = before.guests.find((one) => one.id === guest.id);

    return was != null && placeKey(was.seat) !== placeKey(guest.seat);
  });
  const [only] = moved;

  if (moved.length !== 1 || only?.seat == null || only.fullName == null) return null;

  return {
    words: t('seating.colleagueMoved', {
      who,
      name: only.fullName,
      table: placeName(t, after, only.seat),
    }),
  };
}
