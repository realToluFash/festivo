import { type FloorItem, floorBox, footprintOf } from '@soirely/domain';

import { turn } from './seatingRoom.ts';

export interface Place {
  xCm: number;
  yCm: number;
  rotation: number;
}

/** An item as a finger finds it and the walls hold it, worked out ahead: a gesture runs off React's thread, where the domain's own functions cannot be called. */
export interface Grip {
  id: string;
  from: Place;
  round: boolean;
  half: readonly [number, number];
  /** How far it can go before each wall, in cm. */
  across: readonly [number, number];
  down: readonly [number, number];
  turns: boolean;
}

const TWIST_FROM = 10;
const TWIST_WHOLE = 25;
const PINCH_STILL = 0.15;

export function placeOf(item: FloorItem): Place {
  const { xCm, yCm } = item.one;

  return { xCm, yCm, rotation: item.kind === 'seat' ? 0 : item.one.rotation };
}

export function gripOf(item: FloorItem, room: { widthCm: number; lengthCm: number }): Grip {
  const foot = footprintOf(item);
  const box = floorBox(foot);

  return {
    id: item.one.id,
    from: placeOf(item),
    round: foot.round,
    half: foot.half,
    across: [Math.min(0, -box.x0), Math.max(0, room.widthCm - box.x1)],
    down: [Math.min(0, -box.y0), Math.max(0, room.lengthCm - box.y1)],
    turns: item.kind === 'row' || (item.kind === 'table' && item.one.shape !== 'round'),
  };
}

/** Which item is under a point of the room, in cm, the nearest when two reach it, or -1; `slop` widens each by that much. */
export function gripAt(
  grips: readonly Grip[],
  [x, y]: readonly [number, number],
  slop: number,
): number {
  'worklet';
  let best = -1;
  let least = slop;

  for (let i = 0; i < grips.length; i += 1) {
    const { from, half, round } = grips[i]!;
    const [lx, ly] = turn([x - from.xCm, y - from.yCm], -from.rotation);
    const d = round
      ? Math.hypot(lx, ly) - half[0]
      : Math.max(Math.abs(lx) - half[0], Math.abs(ly) - half[1]);

    if (d < least || (best < 0 && d === least)) {
      best = i;
      least = d;
    }
  }

  return best;
}

/** A length on the grid, a step in cm, or in whole cm with no grid. */
export function onGrid(cm: number, grid: number | null): number {
  'worklet';

  return Math.round(grid == null ? cm : Math.round(cm / grid) * grid);
}

/** Where a one-finger drag puts an item: snapped, and held at the wall where it still fits (the demo's heldInside). */
export function draggedTo(
  { from, across, down }: Grip,
  [dx, dy]: readonly [number, number],
  s: number,
  grid: number | null,
): [number, number] {
  'worklet';
  const x = onGrid(from.xCm + dx / s, grid) - from.xCm;
  const y = onGrid(from.yCm + dy / s, grid) - from.yCm;

  return [
    Math.round(from.xCm + Math.min(Math.max(x, across[0]), across[1])),
    Math.round(from.yCm + Math.min(Math.max(y, down[0]), down[1])),
  ];
}

/** Whether two fingers turn the item between them, not the zoom: past 10° with their distance still. */
export function twisting(degrees: number, stretch: number): boolean {
  'worklet';

  return Math.abs(degrees) > TWIST_FROM && Math.abs(stretch - 1) < PINCH_STILL;
}

/** The angle two fingers make, from -180 to 180, on from the one before it, so a turn past half a circle goes on. */
export function turnedOn(before: number, radians: number): number {
  'worklet';
  const degrees = (radians * 180) / Math.PI;

  return before + ((((degrees - before + 180) % 360) + 360) % 360) - 180;
}

/** How far an item is shown turned: it starts from still where the twist is told, and is with the fingers from 25°. */
export function twistShown(degrees: number): number {
  'worklet';
  const far = Math.abs(degrees);
  if (far >= TWIST_WHOLE) return degrees;
  const eased = (Math.max(0, far - TWIST_FROM) * TWIST_WHOLE) / (TWIST_WHOLE - TWIST_FROM);

  return degrees < 0 ? -eased : eased;
}
