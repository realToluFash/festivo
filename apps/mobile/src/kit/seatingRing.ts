import { CHAIR_RADIUS_CM, type FloorItem, isRoundShape, tableExtent } from '@soirely/domain';

import type { Box } from './seatingCard.ts';
import { rotationOf } from './seatingRoom.ts';

export const LIT_PAD = 10;
export const CHAIRS_FROM = 0.25;
export const RING = 3;

export function isRound(item: FloorItem): boolean {
  return item.kind !== 'row' && (item.kind === 'seat' || isRoundShape(item.one.shape));
}

export function litHalf(item: FloorItem, chairs: boolean): [number, number] {
  if (item.kind === 'table') {
    if (chairs) return tableExtent(item.one);
    return isRoundShape(item.one.shape)
      ? [item.one.widthCm / 2, item.one.widthCm / 2]
      : [item.one.widthCm / 2, item.one.lengthCm / 2];
  }
  if (item.kind === 'row')
    return [((item.one.seats - 1) / 2) * item.one.spacingCm + CHAIR_RADIUS_CM, CHAIR_RADIUS_CM];
  return [CHAIR_RADIUS_CM, CHAIR_RADIUS_CM];
}

/** Where a colleague's ring is drawn about an item, as the demo's ringAbout: its line's inner edge, a round one's radius or a square one's half-sides before its turn, close about the item unless it is lit. */
export function colleagueRing(
  item: FloorItem,
  s: number,
  lit: boolean,
): { gw: number; gh: number } {
  const chairs = s >= CHAIRS_FROM;
  const [hx, hy] = litHalf(item, chairs);
  const pad = (lit ? LIT_PAD : chairs ? 2 : 0) + (isRound(item) ? 3.5 : 2);

  return { gw: hx * s + pad, gh: hy * s + pad };
}

/** The box, in px, that a colleague's ring about the item reaches, so its words can sit outside it. */
export function colleagueReach(
  item: FloorItem,
  v: { s: number; ox: number; oy: number },
  lit: boolean,
): Box {
  const { gw, gh } = colleagueRing(item, v.s, lit);
  const rx = gw + RING;
  const ry = gh + RING;
  const round = isRound(item);
  const a = (rotationOf(item) * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const n = Math.abs(Math.sin(a));
  const [hx, hy] = round ? [rx, rx] : [rx * c + ry * n, rx * n + ry * c];
  const cx = v.ox + item.one.xCm * v.s;
  const cy = v.oy + item.one.yCm * v.s;

  return { x: cx - hx, y: cy - hy, w: 2 * hx, h: 2 * hy };
}
