import { fitWidest } from '../layout/textSize.ts';

export const PUSH_TITLE = 16;
export const PUSH_REASON = 14;

export function pushAskSize(size: number, scale: number, widest: number, room: number): number {
  return fitWidest(size, size * scale, widest, Math.max(room, 1));
}
