import { breakableName } from '../../kit/nameBreaks.ts';
import { wordsIn } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';

/** Name, Section, Seats and Seated's shares of the List's width. */
export const LIST_SHARES = [1.4, 1, 0.7, 2] as const;
export const LIST_GAP = tokens.spaceSm;
/** Past this share of the row one long word in Name would leave the other three a word to a line. */
const NAME_MOST = 0.5;

/** Drawn widths: the List's own, each column's widest word, Name's with its tile, and the row's Seat here, 0 where no row has one. */
export interface ListWidths {
  room: number;
  name: number;
  section: number;
  seats: number;
  seated: number;
  pill: number;
}

export const NO_LIST_WIDTHS: ListWidths = {
  room: 0,
  name: 0,
  section: 0,
  seats: 0,
  seated: 0,
  pill: 0,
};

/** `under` puts Name on a line of its own, with the other three columns on the line below it. */
export interface ListColumns {
  under: boolean;
  widths: readonly number[];
}

/** The words of a column one to a line, so the text is as wide as its widest word; a hyphenated name counts as two, as it is drawn. */
export function onePerLine(texts: readonly string[]): string {
  return wordsIn(texts.map((text) => breakableName(text).replaceAll('\u200B', '\n'))).join('\n');
}

/** `room` by `shares`, each column at least what it needs, or null when the needs alone are wider. */
export function shareOut(
  room: number,
  shares: readonly number[],
  needs: readonly number[],
): number[] | null {
  if (needs.reduce((sum, need) => sum + need, 0) > room) return null;
  const atNeed = new Set<number>();

  for (;;) {
    const left = needs.reduce((sum, need, i) => (atNeed.has(i) ? sum - need : sum), room);
    const parts = shares.reduce((sum, share, i) => (atNeed.has(i) ? sum : sum + share), 0);
    const widths = shares.map((share, i) =>
      atNeed.has(i) ? (needs[i] ?? 0) : (left * share) / parts,
    );
    const short = widths.findIndex((width, i) => !atNeed.has(i) && width < (needs[i] ?? 0));
    if (short < 0) return widths.map(Math.floor);
    atNeed.add(short);
  }
}

/** Four columns while each has room for its widest word and Name takes no more than half; past that Name goes above the other three (sc-204943). Null until measured. */
export function listColumns(widths: ListWidths): ListColumns | null {
  const { room, pill, ...columns } = widths;
  const needs = [columns.name, columns.section, columns.seats, columns.seated].map((width) =>
    width === 0 ? 0 : Math.ceil(width) + 1,
  );
  if (room === 0 || needs.includes(0)) return null;

  const beside = pill === 0 ? 0 : pill + LIST_GAP;
  const line = room - beside - 3 * LIST_GAP;
  const four = (needs[0] ?? 0) > line * NAME_MOST ? null : shareOut(line, LIST_SHARES, needs);
  if (four != null) return { under: false, widths: four };

  const rest = needs.slice(1);
  const under = room - 2 * LIST_GAP;
  const wanted = rest.reduce((sum, need) => sum + need, 0);

  return {
    under: true,
    widths:
      shareOut(under, LIST_SHARES.slice(1), rest) ??
      rest.map((need) => Math.floor((under * need) / wanted)),
  };
}
