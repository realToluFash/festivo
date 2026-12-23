import type {
  SeatingArrangement,
  SeatingPlan,
  SeatingRow,
  SeatingTable,
  SingleSeat,
} from '@soirely/api-client';
import { type FloorBox, type Footprint, floorBox, overlapping } from './seatingFloor.ts';
import { rowExtent } from './seatingRows.ts';
import { CHAIR_RADIUS_CM, isRoundShape, tableExtent } from './seatingTables.ts';

export type FloorItem =
  | { kind: 'table'; one: SeatingTable }
  | { kind: 'row'; one: SeatingRow }
  | { kind: 'seat'; one: SingleSeat };

export function placementOf(item: FloorItem): SeatingArrangement {
  return {
    kind: item.kind,
    id: item.one.id,
    xCm: item.one.xCm,
    yCm: item.one.yCm,
    version: item.one.version,
  };
}

export function floorItems(plan: SeatingPlan): FloorItem[] {
  return [
    ...plan.tables.map((one) => ({ kind: 'table' as const, one })),
    ...plan.rows.map((one) => ({ kind: 'row' as const, one })),
    ...plan.singleSeats.map((one) => ({ kind: 'seat' as const, one })),
  ];
}

/** A table's or row's chairs that can be used. */
export function usableSeats(item: { seats: number; unusableSeats: readonly number[] }): number {
  return item.seats - item.unusableSeats.length;
}

export function seatsOf(item: FloorItem): number {
  return item.kind === 'seat' ? (item.one.unusable ? 0 : 1) : usableSeats(item.one);
}

export function footprintOf(item: FloorItem): Footprint {
  const { xCm, yCm } = item.one;

  if (item.kind === 'table')
    return {
      xCm,
      yCm,
      rotation: item.one.rotation,
      round: isRoundShape(item.one.shape),
      half: tableExtent(item.one),
    };
  if (item.kind === 'row')
    return { xCm, yCm, rotation: item.one.rotation, round: false, half: rowExtent(item.one) };
  return { xCm, yCm, rotation: 0, round: true, half: [CHAIR_RADIUS_CM, CHAIR_RADIUS_CM] };
}

export function boxOf(item: FloorItem): FloorBox {
  return floorBox(footprintOf(item));
}

/** As the API's FloorGeometry::inReadingOrder: a line holds the items whose centres sit within half the first one's depth of it, so tables a few centimetres out of line don't number in a zigzag. */
export function inReadingOrder(items: readonly FloorItem[]): FloorItem[] {
  const left = [...items].sort((a, b) => a.one.yCm - b.one.yCm || a.one.xCm - b.one.xCm);
  const out: FloorItem[] = [];

  while (left.length > 0) {
    const first = left[0]!;
    const b = boxOf(first);
    const reach = (b.y1 - b.y0) / 2;
    const line = left.filter((item) => Math.abs(item.one.yCm - first.one.yCm) <= reach);

    out.push(...line.sort((a, c) => a.one.xCm - c.one.xCm));
    for (const item of line) left.splice(left.indexOf(item), 1);
  }
  return out;
}

/** Every item that overlaps another, outlined on the floor. */
export function overlappingIds(plan: SeatingPlan): Set<string> {
  const items = floorItems(plan).map((item) => ({ id: item.one.id, at: footprintOf(item) }));
  const over = new Set<string>();

  items.forEach((a, index) => {
    for (const b of items.slice(index + 1))
      if (overlapping(a.at, b.at)) {
        over.add(a.id);
        over.add(b.id);
      }
  });
  return over;
}
