import { actionsUnder } from '../../layout/titleFit.ts';
import { tokens } from '../../theme/tokens.ts';

/** The sides Pill's `pillFit` draws on the top row; on its own row the pill draws `pillFull`'s `tokens.spaceXxl`. */
export const PILL_FIT_SIDE = 22;

/** Assistant's width as it would draw on the top row, whichever row it is measured on, so the row it takes never changes the width that chose it (sc-3983, #7553). */
export function assistantTopWidth(measured: number, ownRow: boolean): number {
  return ownRow && measured > 0 ? measured + 2 * (PILL_FIT_SIDE - tokens.spaceXxl) : measured;
}

/** Whether Assistant takes its own row under Back and the bell: as `assistantGoesUnder`, with Assistant counted at its top-row width. */
export function assistantUnderAt({
  room,
  sides,
  back,
  measured,
  ownRow,
}: {
  room: number;
  sides: number;
  back: number;
  /** Assistant as last drawn. */
  measured: number;
  /** Whether it was drawn on its own row. */
  ownRow: boolean;
}): boolean {
  return actionsUnder({
    room: Math.max(0, room - sides * 2),
    title: back,
    extra: 0,
    plus: 0,
    bell: assistantTopWidth(measured, ownRow) + tokens.spaceSm + tokens.sizeHit,
    gap: tokens.spaceSm,
  });
}
