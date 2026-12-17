import {
  ApiError,
  type SeatingArrangement,
  type SeatingPlan,
  type SeatingTable,
  type TableShape,
} from '@soirely/api-client';
import { type FloorItem, isRoundShape } from '@soirely/domain';
import { type TFunction } from 'i18next';

export {
  type FloorItem,
  floorItems,
  footprintOf,
  overlappingIds,
  placementOf,
  seatsOf,
} from '@soirely/domain';

export type ItemKind = Exclude<SeatingArrangement['kind'], 'feature'>;

/** What one step changes of an item: where it stands, a table's or row's turn and a table's size, and the item's version when the step began. */
export type Placement = SeatingArrangement;

export type SaveState = 'saved' | 'saving' | 'retrying' | 'notSaved';

export type Placing = { kind: 'table'; shape: TableShape } | { kind: 'row' } | { kind: 'seat' };

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const ROUND_HANDLES: readonly [Handle, number, number][] = [
  ['nw', -1, -1],
  ['ne', 1, -1],
  ['se', 1, 1],
  ['sw', -1, 1],
];
export const LONG_HANDLES: readonly [Handle, number, number][] = [
  ['nw', -1, -1],
  ['n', 0, -1],
  ['ne', 1, -1],
  ['e', 1, 0],
  ['se', 1, 1],
  ['s', 0, 1],
  ['sw', -1, 1],
  ['w', -1, 0],
];

/** Where targets overlap on a short table, the press goes to the nearest handle, or moves the table (null) when its centre is nearer still. */
export function pressedHandle(
  table: SeatingTable,
  pressed: Handle,
  [x, y]: [number, number],
): Handle | null {
  const round = isRoundShape(table.shape);
  const hw = table.widthCm / 2;
  const hl = (round ? table.widthCm : table.lengthCm) / 2;
  let nearest: Handle | null = null;
  let distance = Math.hypot(x, y);

  for (const [name, sx, sy] of round ? ROUND_HANDLES : LONG_HANDLES) {
    const from = Math.hypot(x - sx * hw, y - sy * hl);

    if (from < distance || (from === distance && name === pressed)) {
      nearest = name;
      distance = from;
    }
  }
  return nearest;
}

export function itemName(t: TFunction, item: FloorItem): string {
  return item.kind === 'row' ? t('seating.rowName', { label: item.one.label }) : item.one.name;
}

/** A refused Seat here or Swap: where a colleague has seated the guest, else still without a seat (sc-145506). */
export function raceWords(t: TFunction, error: unknown, name: string): string {
  const at = error instanceof ApiError ? error.problem.nowAt : undefined;

  if (at == null) return t('seating.race', { name });
  return t('seating.raceSeated', {
    name,
    place: at.kind === 'row' ? t('seating.rowName', { label: at.name }) : at.name,
  });
}

/** The plan as it shows while a step is being dragged or saved: the change stays on screen until it is saved or refused. */
export function withPlacements(
  plan: SeatingPlan,
  placements: Readonly<Record<string, Placement>>,
): SeatingPlan {
  if (Object.keys(placements).length === 0) return plan;
  const placed = <T extends { id: string }>(one: T): T => {
    const at = placements[one.id];

    if (at == null) return one;
    const { kind: _kind, id: _id, ...fields } = at;

    return { ...one, ...fields };
  };

  return {
    ...plan,
    tables: plan.tables.map(placed),
    rows: plan.rows.map(placed),
    singleSeats: plan.singleSeats.map(placed),
    features: plan.features.map(placed),
  };
}
