export interface Span {
  y: number;
  high: number;
}

/** Layout is rounded to the screen’s own dots, so less than this is no cut. */
export const SLACK = 1;

/** Whether a part of what scrolls is whole in the room it scrolls in, or fills it. */
export function isInSight(one: Span, y: number, room: number, slack = SLACK): boolean {
  return y <= one.y + slack && one.y + Math.min(one.high, room) <= y + room + SLACK;
}
