import { tokens } from '../../theme/tokens.ts';
import { stacks } from '../overviewStages/overviewStagesFit.ts';
import { type View, rowOf } from './guestListRules.ts';

/** Whether Group and Needs stand over their values: beside them, the longer name would take half of what the row has for its words. */
export function namesStandAbove(longer: number, room: number): boolean {
  return room > 0 && longer >= room / 2;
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

/** At the accessibility sizes the menu of filters takes the room the window has, up to twice its usual width. */
export function menuWidth(textScale: number, across: number): number {
  return stacks(textScale) ? Math.min(576, across - 2 * tokens.spaceLg) : 288;
}
