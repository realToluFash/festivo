import type { TFunction } from 'i18next';

const LOW = '\u0001';
const HIGH = '\u0002';

/** A range in its two pieces, each amount with the joining word before it; anything else whole. */
export function figurePieces(t: TFunction, figure: string): string[] {
  const words = t('budget.range', { low: LOW, high: HIGH });
  const between = words.slice(words.indexOf(LOW) + 1, words.indexOf(HIGH));
  const at = figure.indexOf(between);

  return at < 0 ? [figure] : [figure.slice(0, at), figure.slice(at).trimStart()];
}

const BANDS = [12, 15, 18, 22, 30] as const;

/** The row of sc-215667's size table the longest piece falls in; cardFigure.css has each row's widths. */
export function figureBand(pieces: readonly string[]): string {
  const longest = Math.max(...pieces.map((piece) => [...piece].length));
  const band = BANDS.find((most) => longest <= most);

  return band == null ? 'is-over' : `is-${band}`;
}
