import {
  type SeatingPlan,
  type SeatingRow,
  type SeatingRowChanges,
  type SeatingTableChanges,
  type SectionColour,
  type SingleSeat,
  type SingleSeatChanges,
  type TableShape,
} from '@soirely/api-client';
import { type FloorItem, footprintOf, insideRoom, nameKey } from '@soirely/domain';

import { withOne } from '../../kit/seatingArrange.ts';
import { COPY_OFFSET_CM, STARTS_AT, type Spot, nearestFree, pulledIn } from './seatingRoomFloor.ts';
import type { RoomSize } from './seatingRoomFlow.ts';
import { type Answer, clearSeats, done, placeAt, resizeRoom, settled } from './seatingRoomRules.ts';
import {
  type Adding,
  addTable,
  changeTable,
  deleteTable,
  duplicateTable,
} from './seatingRoomTables.ts';

export type Change =
  | { kind: 'add'; what: TableShape | 'row' | 'seat'; at: Spot | null }
  | { kind: 'table'; id: string; changes: SeatingTableChanges }
  | { kind: 'row'; id: string; changes: SeatingRowChanges }
  | { kind: 'seat'; id: string; changes: SingleSeatChanges }
  | { kind: 'move'; id: string; at: Spot }
  | { kind: 'duplicate' | 'clear' | 'delete'; id: string }
  | { kind: 'room'; room: RoomSize }
  | { kind: 'addSection'; name: string; colour: SectionColour }
  | { kind: 'section'; id: string; name: string; colour: SectionColour }
  | { kind: 'deleteSection'; id: string };

/** The names the server gives what is added, in the organiser's own language. */
export interface Names {
  table: (n: number) => string;
  seat: (n: number) => string;
}

/** 1 is A, 26 is Z, 27 is AA. */
export function rowLabel(n: number): string {
  let label = '';
  for (let left = n; left > 0; left = Math.floor((left - 1) / 26))
    label = String.fromCharCode(65 + ((left - 1) % 26)) + label;

  return label;
}

function firstFree(taken: readonly string[], named: (n: number) => string): string {
  const keys = new Set(taken.map(nameKey));
  let n = 1;
  while (keys.has(nameKey(named(n)))) n += 1;

  return named(n);
}

function placedIn(plan: SeatingPlan, item: FloorItem, from: Spot): Spot {
  return nearestFree(plan, item, from) ?? pulledIn(plan, item, from);
}

function withRow(plan: SeatingPlan, id: string, like: Partial<SeatingRow>, from: Spot): Answer {
  const row: SeatingRow = {
    seats: 10,
    spacingCm: 50,
    rotation: 0,
    sectionId: null,
    unusableSeats: [],
    ...like,
    id,
    label: firstFree(
      plan.rows.map((one) => one.label),
      rowLabel,
    ),
    xCm: from[0],
    yCm: from[1],
    version: 1,
    changedBy: null,
    seated: [],
  };
  const [xCm, yCm] = placedIn(plan, { kind: 'row', one: row }, from);

  return done(settled({ ...plan, rows: [...plan.rows, { ...row, xCm, yCm }] }), { tableId: id });
}

function withSeat(plan: SeatingPlan, id: string, named: Names['seat'], from: Spot): Answer {
  const seat: SingleSeat = {
    id,
    name: firstFree(
      plan.singleSeats.map((one) => one.name),
      named,
    ),
    sectionId: null,
    xCm: from[0],
    yCm: from[1],
    unusable: false,
    version: 1,
    changedBy: null,
    seated: [],
  };
  const [xCm, yCm] = placedIn(plan, { kind: 'seat', one: seat }, from);

  return done(settled({ ...plan, singleSeats: [...plan.singleSeats, { ...seat, xCm, yCm }] }), {
    tableId: id,
  });
}

function swappedIn(plan: SeatingPlan, item: FloorItem): SeatingPlan {
  const put = <One extends { id: string }>(list: readonly One[], one: One) =>
    list.map((now) => (now.id === one.id ? one : now));

  return settled({
    ...plan,
    ...(item.kind === 'table' && { tables: put(plan.tables, item.one) }),
    ...(item.kind === 'row' && { rows: put(plan.rows, item.one) }),
    ...(item.kind === 'seat' && { singleSeats: put(plan.singleSeats, item.one) }),
  });
}

/** As the API's changeRow: a row with somebody past its new end is refused, where a table moves them up. */
function changeRow(plan: SeatingPlan, id: string, changes: SeatingRowChanges): Answer {
  const row = plan.rows.find((one) => one.id === id);
  if (row == null) return { kind: 'gone' };
  const { label } = changes;
  if (
    label != null &&
    plan.rows.some((one) => one.id !== id && nameKey(one.label) === nameKey(label))
  )
    return { kind: 'nameTaken' };
  const seats = changes.seats ?? row.seats;
  const unusable = changes.unusableSeats ?? row.unusableSeats.filter((seat) => seat <= seats);
  const blocked = row.seated.find(({ seat }) => unusable.includes(seat));
  if (blocked != null) return { kind: 'inUse', guestId: blocked.guestId };
  const last = row.seated.at(-1);
  if (last != null && last.seat > seats)
    return { kind: 'pastEnd', guestId: last.guestId, seat: last.seat };

  return done(
    swappedIn(plan, {
      kind: 'row',
      one: {
        ...row,
        ...changes,
        label: label?.trim() ?? row.label,
        seats,
        unusableSeats: [...unusable].sort((a, b) => a - b),
        version: row.version + 1,
      },
    }),
    { tableId: id },
  );
}

function changeSeat(plan: SeatingPlan, id: string, changes: SingleSeatChanges): Answer {
  const seat = plan.singleSeats.find((one) => one.id === id);
  if (seat == null) return { kind: 'gone' };
  const { name } = changes;
  if (
    name != null &&
    plan.singleSeats.some((one) => one.id !== id && nameKey(one.name) === nameKey(name))
  )
    return { kind: 'nameTaken' };
  const [sitter] = seat.seated;
  if (changes.unusable === true && sitter != null)
    return { kind: 'inUse', guestId: sitter.guestId };

  return done(
    swappedIn(plan, {
      kind: 'seat',
      one: { ...seat, ...changes, name: name?.trim() ?? seat.name, version: seat.version + 1 },
    }),
    { tableId: id },
  );
}

function move(plan: SeatingPlan, id: string, [xCm, yCm]: Spot): Answer {
  const item = placeAt(plan, id);
  if (item == null) return { kind: 'gone' };
  const next = withOne(item, { xCm, yCm, version: item.one.version + 1 });

  return insideRoom(footprintOf(next), plan)
    ? done(swappedIn(plan, next), { tableId: id })
    : { kind: 'outside', ids: [id] };
}

/** Refused where the change itself takes it past a wall: what already stood there may still be renamed. */
function keptInside(plan: SeatingPlan, id: string, answer: Answer): Answer {
  const inside = (now: SeatingPlan) => {
    const item = placeAt(now, id);

    return item == null || insideRoom(footprintOf(item), now);
  };

  return answer.kind === 'done' && inside(plan) && !inside(answer.plan)
    ? { kind: 'outside', ids: [id] }
    : answer;
}

function duplicate(plan: SeatingPlan, id: string, adding: Adding): Answer {
  const row = plan.rows.find((one) => one.id === id);
  if (row == null) return duplicateTable(plan, id, adding);
  const { seats, spacingCm, rotation, sectionId, unusableSeats } = row;

  return withRow(plan, adding.id, { seats, spacingCm, rotation, sectionId, unusableSeats }, [
    row.xCm + COPY_OFFSET_CM[0],
    row.yCm + COPY_OFFSET_CM[1],
  ]);
}

function removed(plan: SeatingPlan, id: string): Answer {
  if (plan.tables.some((one) => one.id === id)) return deleteTable(plan, id);
  if (placeAt(plan, id) == null) return { kind: 'gone' };
  const cleared = clearSeats(plan, id);

  return done(
    settled({
      ...cleared.plan,
      rows: plan.rows.filter((one) => one.id !== id),
      singleSeats: plan.singleSeats.filter((one) => one.id !== id),
    }),
    { moves: cleared.moves, tableId: id },
  );
}

function inNoSection(plan: SeatingPlan, id: string): SeatingPlan {
  const out = <One extends { sectionId: string | null }>(list: readonly One[]) =>
    list.map((one) => (one.sectionId === id ? { ...one, sectionId: null } : one));

  return settled({
    ...plan,
    sections: plan.sections.filter((one) => one.id !== id),
    tables: out(plan.tables),
    rows: out(plan.rows),
    singleSeats: out(plan.singleSeats),
  });
}

function sectioned(
  plan: SeatingPlan,
  change: Extract<Change, { colour: SectionColour }>,
  newId: string,
): Answer {
  const id = change.kind === 'section' ? change.id : newId;
  const name = change.name.trim();
  if (plan.sections.some((one) => one.id !== id && nameKey(one.name) === nameKey(name)))
    return { kind: 'nameTaken' };
  if (change.kind === 'addSection')
    return done(
      settled({
        ...plan,
        sections: [
          ...plan.sections,
          {
            id,
            name,
            colour: change.colour,
            version: 1,
            tables: 0,
            rows: 0,
            singleSeats: 0,
            seats: 0,
          },
        ],
      }),
    );
  if (!plan.sections.some((one) => one.id === id)) return { kind: 'gone' };

  return done({
    ...plan,
    sections: plan.sections.map((one) =>
      one.id === id ? { ...one, name, colour: change.colour, version: one.version + 1 } : one,
    ),
  });
}

export function arrangedPlan(plan: SeatingPlan, change: Change, id: string, names: Names): Answer {
  const adding: Adding = { id, named: names.table, mustFit: false, on: 'tablet' };

  switch (change.kind) {
    case 'add': {
      const { what, at } = change;
      const middle = STARTS_AT.tablet(plan);
      if (what === 'row') return withRow(plan, id, {}, middle);
      if (what === 'seat') return withSeat(plan, id, names.seat, middle);
      const added = addTable(plan, what, adding);

      return at == null || added.kind !== 'done' ? added : move(added.plan, id, at);
    }
    case 'table':
      return keptInside(plan, change.id, changeTable(plan, change.id, change.changes));
    case 'row':
      return keptInside(plan, change.id, changeRow(plan, change.id, change.changes));
    case 'seat':
      return changeSeat(plan, change.id, change.changes);
    case 'move':
      return move(plan, change.id, change.at);
    case 'duplicate':
      return duplicate(plan, change.id, adding);
    case 'clear':
      return placeAt(plan, change.id) == null ? { kind: 'gone' } : clearSeats(plan, change.id);
    case 'delete':
      return removed(plan, change.id);
    case 'room':
      return resizeRoom(plan, change.room);
    case 'addSection':
    case 'section':
      return sectioned(plan, change, id);
    case 'deleteSection':
      return done(inNoSection(plan, change.id));
  }
}
