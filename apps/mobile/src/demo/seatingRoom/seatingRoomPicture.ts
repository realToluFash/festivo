import type { RoomFeature, SeatingPlan } from '@soirely/api-client';
import { CHAIR_RADIUS_CM, type FloorItem, floorItems, isRoundShape } from '@soirely/domain';

const TALLEST = 200;
const NAMED_FROM = 16;
const EXIT = 3.5;
const THINNEST = { table: 9, row: 5 };
const SMALLEST_SEAT = 3;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Mark =
  | { round: true; x: number; y: number; radius: number }
  | { round: false; x: number; y: number; wide: number; long: number; rotation: number };

export interface Picture {
  scale: number;
  width: number;
  height: number;
  features: { feature: RoomFeature; box: Box; names: boolean }[];
  places: { item: FloorItem; mark: Mark }[];
}

function markOf(item: FloorItem, scale: number): Mark {
  const [x, y] = [item.one.xCm * scale, item.one.yCm * scale];
  if (item.kind === 'seat')
    return { round: true, x, y, radius: Math.max(CHAIR_RADIUS_CM * scale, SMALLEST_SEAT) };
  if (item.kind === 'table' && isRoundShape(item.one.shape))
    return { round: true, x, y, radius: (item.one.widthCm * scale) / 2 };
  const [wideCm, longCm] =
    item.kind === 'table'
      ? [item.one.widthCm, item.one.lengthCm]
      : [(item.one.seats - 1) * item.one.spacingCm + 2 * CHAIR_RADIUS_CM, 2 * CHAIR_RADIUS_CM];
  const long = Math.max(longCm * scale, THINNEST[item.kind]);

  return { round: false, x, y, wide: wideCm * scale, long, rotation: item.one.rotation };
}

/** The room to scale in the width there is, and never so tall that it pushes the list off the screen. */
export function pictureOf(plan: SeatingPlan, across: number): Picture {
  const scale = Math.min(across / plan.widthCm, TALLEST / plan.lengthCm);
  const width = plan.widthCm * scale;
  const features = plan.features.map((feature) => {
    const [wide, long] = [feature.widthCm * scale, feature.lengthCm * scale];
    const y = feature.yCm * scale - long / 2;
    const left = feature.xCm < plan.widthCm / 2;
    const box =
      feature.kind === 'exit'
        ? { x: left ? 1.5 : width - 1.5 - EXIT, y, width: EXIT, height: long }
        : { x: feature.xCm * scale - wide / 2, y: y + 1.5, width: wide, height: long };

    return { feature, box, names: feature.kind === 'stage' && long >= NAMED_FROM };
  });

  const places = floorItems(plan).map((item) => ({ item, mark: markOf(item, scale) }));

  return { scale, width, height: Math.round(plan.lengthCm * scale), features, places };
}
