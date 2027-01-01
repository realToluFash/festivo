import type { SeatingPlan, SeatingTable } from '@soirely/api-client';
import { type FloorBox, type FloorItem, boxOf, floorItems, nameKey } from '@soirely/domain';

import { type Room, type Spot, featureBox, nearestFree, pulledIn } from './seatingRoomFloor.ts';
import type { RoomSize } from './seatingRoomFlow.ts';
import { type Answer, type Done, done, settled, withMoves } from './seatingRoomRules.ts';

/** Where the server puts a copy: to the right of the first and below it. */
const COPY_OFFSET_CM = [60, 420] as const;

export function placedIn(plan: SeatingPlan, item: FloorItem, from: Spot): Spot {
  return nearestFree(plan, item, from) ?? pulledIn(plan, item, from);
}

export function besideCopied({ xCm, yCm }: { xCm: number; yCm: number }): Spot {
  return [xCm + COPY_OFFSET_CM[0], yCm + COPY_OFFSET_CM[1]];
}

/** The first of its names that nothing has yet. */
export function firstFree(taken: readonly string[], named: (n: number) => string): string {
  const keys = new Set(taken.map(nameKey));
  let n = 1;
  while (keys.has(nameKey(named(n)))) n += 1;

  return named(n);
}

export function clearSeats(plan: SeatingPlan, placeId: string): Done {
  const moves = plan.guests.flatMap(({ id, seat }) =>
    seat?.id === placeId ? [{ guestId: id, from: seat, to: null }] : [],
  );

  return done(withMoves(plan, moves), { moves });
}

export function duplicateTable(
  plan: SeatingPlan,
  tableId: string,
  id: string,
  named: (n: number) => string,
): Answer {
  const like = plan.tables.find((one) => one.id === tableId);
  if (like == null) return { kind: 'gone' };
  const table: SeatingTable = {
    ...like,
    id,
    name: firstFree(
      plan.tables.map((one) => one.name),
      named,
    ),
    version: 1,
    changedBy: null,
    seated: [],
  };
  const [xCm, yCm] = placedIn(plan, { kind: 'table', one: table }, besideCopied(like));

  return done(settled({ ...plan, tables: [...plan.tables, { ...table, xCm, yCm }] }), {
    tableId: id,
  });
}

/** What a wall moving in would cut: what already stood past it stays, and refuses nothing (sc-4000). */
export function cutByWalls(plan: SeatingPlan, to: Room): string[] {
  const cut = (box: FloorBox) =>
    (to.widthCm < plan.widthCm && box.x1 > to.widthCm + 0.5) ||
    (to.lengthCm < plan.lengthCm && box.y1 > to.lengthCm + 0.5);

  return [
    ...floorItems(plan).flatMap((item) => (cut(boxOf(item)) ? [item.one.id] : [])),
    ...plan.features.flatMap((feature) => (cut(featureBox(feature)) ? [feature.id] : [])),
  ];
}

export function resizeRoom(plan: SeatingPlan, room: RoomSize): Answer {
  const ids = cutByWalls(plan, room);

  return ids.length > 0 ? { kind: 'outside', ids } : done({ ...plan, ...room });
}
