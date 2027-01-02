interface Stands {
  top: number;
  high: number;
}

const CLEAR = 8;

/** How much further down a button has to start so that it is whole over the fade's edge or wholly under it. */
export function clearOf({ top, high }: Stands, edge: number): number {
  return top < edge && top + high > edge ? Math.ceil(edge - top) : 0;
}

/** How far a page scrolls to bring a button whole over the fade, and no further. */
export function intoSight({ top, high }: Stands, edge: number): number {
  return Math.max(0, Math.ceil(top + high + CLEAR - edge));
}
