import {
  type ColleagueRing,
  type OwnChoice,
  type SayChosen,
  chairMarksOf,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';

import { tokens } from '../theme/tokens.ts';

import type { ListRow } from './seatingList.ts';

/** What the tablet planner has chosen, as the desk tells it (sc-4719): a table, row or seat, or one chair of a table or row. */
export function ownChoiceOf(
  rows: readonly ListRow[],
  chosen: string | null,
  chair: number | null,
): OwnChoice | null {
  const row = rows.find((one) => one.id === chosen);
  if (row == null) return null;

  return { kind: row.item.kind, id: row.id, chair: row.item.kind === 'seat' ? null : chair };
}

/** What the tablet tells colleagues it has chosen: what Arrange has chosen on the Floor plan, or the card whose sheet a manager opened on Tables (sc-60717). The List's Seats sheet opens a row, which is no choice. */
export function tabletChoiceOf(
  rows: readonly ListRow[],
  {
    builds,
    arranged,
    manages,
    onTables,
    opened,
  }: {
    builds: boolean;
    arranged: { id: string | null; chair: number | null };
    manages: boolean;
    onTables: boolean;
    opened: { id: string; chair: number | null } | null;
  },
): OwnChoice | null {
  if (builds) return ownChoiceOf(rows, arranged.id, arranged.chair);
  if (!manages || !onTables || opened == null) return null;

  return ownChoiceOf(rows, opened.id, opened.chair);
}

/** The colleagues ringed about an item itself, in the order they chose it: where chairs are drawn, those who chose all of it, since a seat's choosers ring that chair; where they are hidden, every one of them in one stack (sc-140932). */
export function stackOn<T extends { chair: number | null }>(
  rings: readonly T[] | undefined,
  chairs: boolean,
): readonly T[] {
  if (rings == null) return [];

  return chairs ? rings.filter((one) => one.chair == null) : rings;
}

/** The colleagues the panel's note names for an item, as the desk's: those who chose all of it, in the order they chose it; a seat's choosers are ringed but not named (sc-140932). */
export function namedOn<T extends { chair: number | null }>(
  rings: readonly T[] | undefined,
): readonly T[] {
  return stackOn(rings, true);
}

/** The tablet's words for who chose an item or a seat. */
export function sayChosen(t: TFunction): SayChosen {
  return (key, words) => t(`seating.${key}`, words);
}

/** Each further colleague's ring about a card or a chair sits 5 px outside the last (sc-60717). */
export const RING_STEP = 5;
export const PILL_WIDTH = 30;
export const PILL_HEIGHT = 22;
/** Each further pill along a card's ring sits 44 px right of the last. */
export const PILL_STEP = 44;

/** Where the `k`th colleague's ring about a Tables card sits, outside the card by `out`, and its pill on the ring's top edge, 14, 58 and 102 px along it as the board and the web step them, so none covers another. */
export function cardRingAt(k: number): { out: number; pillTop: number; pillLeft: number } {
  const out = cardRingReach(k);

  return { out, pillTop: 1.5 - out - PILL_HEIGHT / 2, pillLeft: 14 + PILL_STEP * k - out };
}

/** A card has room for four colleagues' rings before the next card's: the first four keep theirs, and from a fifth one pill after the fourth's initials counts the rest (sc-138508). */
export const CARD_RINGS = 4;
/** The room about a card: four rings deep, half a pill more above for the pills on the fourth ring, and a gap to the next card's (sc-138508). */
export const CARD_ROOM = RING_STEP * CARD_RINGS;
export const CARD_ROOM_TOP = CARD_ROOM + PILL_HEIGHT / 2;
export const CARD_GAP = tokens.spaceXs;

/** How far the `k`th ring's outer edge reaches beyond its card. */
export function cardRingReach(k: number): number {
  return RING_STEP * (k + 1);
}

export interface CardMark<T> {
  ring: T;
  out: number;
  pillTop: number;
  pillLeft: number;
  more: { words: string; left: number } | null;
}

/** Everything a Tables card draws about itself for the colleagues who chose it, in the order they chose it. */
export function cardRingsOf<T>(rings: readonly T[]): CardMark<T>[] {
  const past = rings.length - CARD_RINGS;

  return rings.slice(0, CARD_RINGS).map((ring, k) => {
    const at = cardRingAt(k);

    return {
      ring,
      ...at,
      more:
        k === CARD_RINGS - 1 && past > 0
          ? { words: `+${past}`, left: at.pillLeft + PILL_STEP }
          : null,
    };
  });
}

/** Where the `k`th colleague's ring about a chair sits, and its pill at the ring's top left, each later pill a pill higher. */
function chairPillAt(chair: { x: number; y: number }, r: number, k: number) {
  const rr = r + 2 + RING_STEP * k;

  return {
    rr,
    pillLeft: chair.x - rr * 0.72 - PILL_WIDTH / 2,
    pillTop: chair.y - rr * 0.72 - PILL_HEIGHT / 2 - (PILL_HEIGHT + 2) * k,
  };
}

/** The rings about a card's chairs that colleagues chose, each later chooser of the same chair further out, with the pill at the ring's top left. A chair rings up to three; from the fourth, two and a "+n" in the third pill's place (sc-139836). */
export function seatRingsAt(
  rings: readonly ColleagueRing[],
  chairs: readonly { seat: number; x: number; y: number }[],
  r: number,
): {
  rings: {
    ring: ColleagueRing;
    x: number;
    y: number;
    rr: number;
    pillLeft: number;
    pillTop: number;
  }[];
  mores: { seat: number; words: string; pillLeft: number; pillTop: number }[];
} {
  const marks = chairs.map((chair) => ({ chair, ...chairMarksOf(rings, chair.seat) }));

  return {
    rings: marks.flatMap(({ chair, rings: ringed }) =>
      ringed.map((ring, k) => ({ ring, x: chair.x, y: chair.y, ...chairPillAt(chair, r, k) })),
    ),
    mores: marks.flatMap(({ chair, rings: ringed, more }) => {
      if (more === 0) return [];
      const { pillLeft, pillTop } = chairPillAt(chair, r, ringed.length);

      return [{ seat: chair.seat, words: `+${more}`, pillLeft, pillTop }];
    }),
  };
}
