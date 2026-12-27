import { type View, rowOf } from './guestListRules.ts';

export const NAMES_GAP = 16;

/** Whether Group and Needs stand over their values: beside them, the longer name would take half of what the row has for its words. */
export function namesStandAbove(longer: number, room: number): boolean {
  return room > 0 && longer + NAMES_GAP >= room / 2;
}

interface Span {
  top: number;
  bottom: number;
}

/** How far a list goes on for the first companion under a pressed fold to be seen whole: never past the companion itself. */
export function foldBrings(companion: Span, sight: Span): number {
  return Math.max(0, Math.min(companion.bottom - sight.bottom, companion.top - sight.top));
}

/** A list left for the other form of it at a new text size opens where this one stood. */
export function placeOf(startAt: number | null, atEnd: boolean) {
  let left: string | null | undefined;

  return {
    leaves: (guest: string | null) => {
      left = guest;
    },
    opens: (view: View) =>
      left === undefined
        ? { startAt, startAtEnd: atEnd }
        : { startAt: rowOf(view, left), startAtEnd: false },
  };
}
