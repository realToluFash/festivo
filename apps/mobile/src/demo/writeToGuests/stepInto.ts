/** Room kept from the fade at a body's foot. */
export const CLEAR = 48;
/** Room over something that starts at the body's top. */
export const START_CLEAR = 12;

export interface Span {
  y: number;
  high: number;
}

/** How far a body scrolls to have all of `view` in sight, and no further. One too tall for that starts at its first line. */
export function stepInto(view: Span, body: Span): number {
  const under = view.y + view.high + CLEAR - (body.y + body.high);
  if (under > 0) return Math.min(under, view.y - body.y - START_CLEAR);
  const over = body.y + CLEAR - view.y;

  return over > 0 ? -over : 0;
}
