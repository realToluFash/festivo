import type { RoomFeature, SeatingPlan } from '@soirely/api-client';

const TALLEST = 200;
const NAMED_FROM = 16;
const EXIT = 3.5;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Picture {
  scale: number;
  width: number;
  height: number;
  features: { feature: RoomFeature; box: Box; names: boolean }[];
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

  return { scale, width, height: Math.round(plan.lengthCm * scale), features };
}
