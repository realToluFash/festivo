import {
  type SeatingMove,
  type SeatingPlan,
  type SeatingTable,
  type SeatingTableChanges,
  TABLE_DEFAULTS,
  type TableShape,
} from '@soirely/api-client';
import { type FloorItem, isRoundShape, nameKey } from '@soirely/domain';

import { type Device, middleOf, nearestFree, nextInRows, pulledIn } from './seatingRoomFloor.ts';
import {
  type Answer,
  type Refusal,
  done,
  firstRun,
  settled,
  usableChairs,
  withMoves,
} from './seatingRoomRules.ts';

export interface Adding {
  id: string;
  named: (n: number) => string;
  mustFit: boolean;
  on: Device;
}

export function addTable(
  plan: SeatingPlan,
  shape: TableShape,
  { id, named, mustFit, on }: Adding,
): Answer {
  const names = new Set(plan.tables.map((table) => nameKey(table.name)));
  let n = 1;
  while (names.has(nameKey(named(n)))) n += 1;
  const middle = middleOf(plan);
  const table: SeatingTable = {
    ...TABLE_DEFAULTS[shape],
    id,
    name: named(n),
    shape,
    sectionId: null,
    endSeats: 0,
    rotation: 0,
    xCm: middle[0],
    yCm: middle[1],
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
  };
  const item: FloorItem = { kind: 'table', one: table };
  const free = on === 'phone' ? nextInRows(plan, item) : nearestFree(plan, item, middle);
  if (free == null && mustFit) return { kind: 'noFit' };
  const [xCm, yCm] = free ?? pulledIn(plan, item, middle);

  return done(settled({ ...plan, tables: [...plan.tables, { ...table, xCm, yCm }] }), {
    tableId: id,
    atCentre: xCm === middle[0] && yCm === middle[1],
  });
}

/** As the API's changeTable: a new shape starts from its own size, ends and turn, and fewer seats move whoever sat past the last one. */
export function changeTable(
  plan: SeatingPlan,
  tableId: string,
  changes: SeatingTableChanges,
): Answer {
  const table = plan.tables.find((one) => one.id === tableId);
  if (table == null) return { kind: 'gone' };
  const { name } = changes;
  if (
    name != null &&
    plan.tables.some((one) => one.id !== tableId && nameKey(one.name) === nameKey(name))
  )
    return { kind: 'nameTaken' };

  const shape = changes.shape ?? table.shape;
  const fresh = shape !== table.shape;
  const base = fresh
    ? { ...TABLE_DEFAULTS[shape], endSeats: 0, rotation: 0 }
    : { widthCm: table.widthCm, lengthCm: table.lengthCm, rotation: table.rotation };
  const seats = changes.seats ?? table.seats;
  const widthCm = changes.widthCm ?? base.widthCm;
  const unusable = changes.unusableSeats ?? table.unusableSeats.filter((seat) => seat <= seats);
  const spaces =
    changes.wheelchairSpaces ??
    (shape === 'cocktail' ? [] : table.wheelchairSpaces).filter(
      (seat) => seat <= seats && !unusable.includes(seat),
    );
  if (changes.wheelchairSpaces != null) {
    const turned = (seat: number) =>
      spaces.includes(seat) !== table.wheelchairSpaces.includes(seat);
    const sitting = table.seated.find(({ seat }) => turned(seat));
    if (sitting != null) return { kind: 'inUse', guestId: sitting.guestId };
    if (shape === 'cocktail' || spaces.some((seat) => seat > seats || unusable.includes(seat)))
      return { kind: 'gone' };
  }
  const next: SeatingTable = {
    ...table,
    name: name?.trim() ?? table.name,
    sectionId: changes.sectionId === undefined ? table.sectionId : changes.sectionId,
    shape,
    seats,
    widthCm,
    lengthCm: isRoundShape(shape) ? widthCm : (changes.lengthCm ?? base.lengthCm),
    endSeats: changes.endSeats ?? (fresh ? 0 : Math.min(table.endSeats, seats)),
    rotation: changes.rotation ?? base.rotation,
    unusableSeats: [...unusable].sort((a, b) => a - b),
    wheelchairSpaces: [...spaces].sort((a, b) => a - b),
    version: table.version + 1,
  };
  const kept = keptSeats(plan, { kind: 'table', one: next });
  if (kept.kind !== 'kept') return kept;
  const changed = {
    ...plan,
    tables: plan.tables.map((one) => (one.id === tableId ? next : one)),
  };

  return done(withMoves(changed, kept.moves), { moves: kept.moves, tableId });
}

function keptSeats(
  plan: SeatingPlan,
  place: FloorItem & { kind: 'table' },
): { kind: 'kept'; moves: SeatingMove[] } | Refusal {
  const { id, seats, unusableSeats } = place.one;
  const there = plan.guests
    .flatMap((guest) => (guest.seat?.id === id ? [{ guest, chair: guest.seat }] : []))
    .sort((a, b) => a.chair.seat - b.chair.seat);
  const blocked = there.find(({ chair }) => unusableSeats.includes(chair.seat));
  if (blocked != null) return { kind: 'inUse', guestId: blocked.guest.id };
  const past = there.filter(({ chair }) => chair.seat > seats);
  if (past.length === 0) return { kind: 'kept', moves: [] };

  const usable = usableChairs(place);
  if (there.length > usable.length) {
    const keep = there.length + unusableSeats.length;

    return { kind: 'belowSeated', seated: there.length, keep };
  }
  const taken = new Set(there.map(({ chair }) => chair.seat));
  const free = usable.filter((seat) => !taken.has(seat));
  const chairs = firstRun(place, free, past.length);

  return {
    kind: 'kept',
    moves: past.map(({ guest, chair }, index) => ({
      guestId: guest.id,
      from: chair,
      to: { ...chair, seat: chairs[index]! },
    })),
  };
}
