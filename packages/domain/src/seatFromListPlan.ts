import type {
  ListedTable,
  SeatListChange,
  SeatingGuest,
  SeatingNotes,
  SeatingPlan,
  SeatingTable,
} from '@soirely/api-client';

import type { Translate } from './eventWords.ts';
import type { ListCheck, ListPerson, ListReply, ListWorld } from './seatFromList.ts';

const REPLIES = {
  coming: 'coming',
  maybe: 'notSure',
  noReply: 'noReply',
} as const satisfies Record<SeatingGuest['reply'], ListReply>;

/** Every table, row and single seat by id, as its name reads. */
export function placeNames(t: Translate, plan: SeatingPlan): Record<string, string> {
  return Object.fromEntries([
    ...plan.tables.map((table) => [table.id, table.name]),
    ...plan.rows.map((row) => [row.id, t('seating.rowName', { label: row.label })]),
    ...plan.singleSeats.map((seat) => [seat.id, seat.name]),
  ]);
}

/** The plan and guest list a pasted table list is read against. The plan names only those who may be seated, so anyone else in the notes book is Not coming. */
export function listWorldOf(
  t: Translate,
  plan: SeatingPlan,
  book: Pick<SeatingNotes, 'guests'>,
  country: string,
): ListWorld {
  const names = new Map(book.guests.map((guest) => [guest.id, guest.fullName]));
  const seatable = new Set(plan.guests.map((guest) => guest.id));
  const nameOf = (guest: SeatingGuest): string => {
    if (guest.fullName != null) return guest.fullName;
    const host = guest.household ?? names.get(guest.leadId ?? '');

    return host == null ? t('seating.held') : t('guestList.guestOf', { host });
  };

  return {
    tables: plan.tables.map((table) => ({
      id: table.id,
      name: table.name,
      chairs: table.seats,
      unusable: table.unusableSeats.length,
    })),
    people: [
      ...plan.guests.map((guest): ListPerson => ({
        id: guest.id,
        name: nameOf(guest),
        host: guest.leadId,
        seat: guest.seat?.id ?? null,
        chair: guest.seat == null ? null : guest.seat.seat - 1,
        party: guest.leadId ?? guest.id,
        reply: guest.fullName == null ? 'held' : REPLIES[guest.reply],
        unnamed: guest.fullName == null,
      })),
      ...book.guests
        .filter((guest) => !seatable.has(guest.id))
        .map((guest): ListPerson => ({
          id: guest.id,
          name: guest.fullName,
          host: guest.leadId ?? null,
          seat: null,
          chair: null,
          party: guest.leadId ?? guest.id,
          reply: 'notComing',
          unnamed: false,
        })),
    ],
    places: placeNames(t, plan),
    country,
  };
}

/** What Seat sends: everyone the check gives a table, those already there included, so the API refuses if any of it has changed. */
export function listedTables(check: ListCheck): ListedTable[] {
  const people = new Map<string, ListedTable['people']>();

  for (const [guestId, { to }] of check.places) {
    const here = people.get(to) ?? [];
    here.push({ guestId, at: check.people.get(guestId)?.seat ?? null });
    people.set(to, here);
  }
  return [...people].map(([tableId, who]) => ({
    tableId,
    name: check.tables.get(tableId)?.name ?? '',
    people: who,
  }));
}

function snuggestRun(all: number, free: readonly number[], count: number): number[] | null {
  const open = new Set(free);
  const starts = free.filter((seat) => !open.has(seat === 1 ? all : seat - 1));
  let snuggest: number[] | null = null;

  for (const start of starts.length === 0 ? free.slice(0, 1) : starts) {
    const run: number[] = [];

    for (let seat = start; run.length < all && open.has(seat); seat = (seat % all) + 1)
      run.push(seat);
    if (run.length >= count && (snuggest == null || run.length < snuggest.length)) snuggest = run;
  }
  return snuggest?.slice(0, count) ?? null;
}

const unbroken = (all: number, seats: readonly number[]): boolean =>
  seats.every((seat, at) => at === 0 || seat === ((seats[at - 1] ?? 0) % all) + 1);

function filled(
  all: number,
  usable: readonly number[],
  last: ReadonlySet<number>,
  sizes: readonly number[],
): number[][] {
  let free = usable;

  return sizes.map((size) => {
    const first = free.filter((seat) => !last.has(seat));
    const taken =
      snuggestRun(all, first, size) ??
      snuggestRun(all, free, size) ??
      [...first, ...free.filter((seat) => last.has(seat))].slice(0, size);

    free = free.filter((seat) => !taken.includes(seat));
    return taken;
  });
}

/** The API's ListChairs::share, so an access need is checked at the chair the save will give: the largest party first, chairs this save empties last. */
export function listChairs(
  table: Pick<SeatingTable, 'seats'>,
  free: readonly number[],
  emptied: readonly number[],
  sizes: readonly number[],
): number[][] {
  const largest = sizes.map((_, at) => at).sort((a, b) => (sizes[b] ?? 0) - (sizes[a] ?? 0));
  const inTurn = largest.map((at) => sizes[at] ?? 0);
  const apart = (chairs: readonly number[][]) =>
    chairs.filter((seats) => !unbroken(table.seats, seats)).length;
  const emptiedLast = filled(table.seats, free, new Set(emptied), inTurn);
  const inOrder = filled(table.seats, free, new Set(), inTurn);
  const best = apart(inOrder) < apart(emptiedLast) ? inOrder : emptiedLast;

  return sizes.map((_, at) => best[largest.indexOf(at)] ?? []);
}

/** The plan as the save would leave it, to say which notes and needs it breaks. A table with too many people keeps the rest without a chair. */
export function planAfterList(plan: SeatingPlan, check: ListCheck): SeatingPlan {
  const moving = new Set(check.changed);
  const seats = new Map<string, SeatingGuest['seat']>();

  for (const table of plan.tables) {
    const parties = new Map<string, string[]>();

    for (const pid of check.changed) {
      if (check.places.get(pid)?.to !== table.id) continue;
      const party = check.people.get(pid)?.host ?? pid;
      parties.set(party, [...(parties.get(party) ?? []), pid]);
    }
    if (parties.size === 0) continue;
    const here = plan.guests.filter((guest) => guest.seat?.id === table.id);
    const kept = new Set(
      here.filter((guest) => !moving.has(guest.id)).map((guest) => guest.seat?.seat),
    );
    const free = Array.from({ length: table.seats }, (_, at) => at + 1).filter(
      (seat) => !kept.has(seat) && !table.unusableSeats.includes(seat),
    );
    const chairs = listChairs(
      table,
      free,
      here.flatMap((guest) => guest.seat?.seat ?? []),
      [...parties.values()].map((party) => party.length),
    );

    [...parties.values()].forEach((party, index) =>
      party.forEach((pid, at) => {
        const seat = chairs[index]?.[at];
        seats.set(pid, seat == null ? null : { kind: 'table', id: table.id, seat });
      }),
    );
  }
  return {
    ...plan,
    guests: plan.guests.map((guest) => {
      const seat = seats.get(guest.id);
      return seat === undefined ? guest : { ...guest, seat };
    }),
  };
}

/** One thing that changed on the plan since the check, by name. `crowded` is a table that lost chairs rather than gained people. */
export type ListPlanChange =
  | { kind: 'gone'; table: string }
  | { kind: 'renamed'; table: string; to: string }
  | { kind: 'filled'; table: string; more: number }
  | { kind: 'crowded'; table: string; people: number; chairs: number }
  | { kind: 'notComing' | 'removed' | 'unseated'; who: string }
  | { kind: 'moved'; who: string; table: string };

/** The API's refusal in names, from the check it refused and the check against the plan as it is now. */
export function listPlanChanges(
  changes: readonly SeatListChange[],
  before: ListCheck,
  after: ListCheck,
): ListPlanChange[] {
  const sitting = (check: ListCheck, table: string) =>
    [...check.people.values()].filter((one) => one.seat === table).length;

  return changes.flatMap((change): ListPlanChange[] => {
    if ('guestId' in change) {
      const who = before.people.get(change.guestId)?.name;

      if (who == null) return [];
      return change.kind === 'moved'
        ? [{ kind: 'moved', who, table: change.to }]
        : [{ kind: change.kind, who }];
    }
    const table = before.tables.get(change.tableId)?.name;

    if (table == null) return [];
    if (change.kind === 'gone') return [{ kind: 'gone', table }];
    if (change.kind === 'renamed') return [{ kind: 'renamed', table, to: change.to }];
    const more = sitting(after, change.tableId) - sitting(before, change.tableId);

    if (more > 0) return [{ kind: 'filled', table, more }];
    const { cap = 0 } = after.room.get(change.tableId) ?? {};
    return [{ kind: 'crowded', table, people: cap + change.over, chairs: cap }];
  });
}
