export type CardPaper = 'A4' | 'Letter';

/** sc-134110: the sizes a table card's name prints at, largest first: 99 pt up to 14 characters, 72 pt past them, then 64, 56 and 48 pt for a name that cannot print whole at its own size. */
export const CARD_NAME_PT = [99, 72, 64, 56, 48] as const;

export type CardNamePt = (typeof CARD_NAME_PT)[number];

const PAPER: Record<CardPaper, { width: number; height: number }> = {
  A4: { width: 595.28, height: 841.89 },
  Letter: { width: 612, height: 792 },
};

/** The paper, the face's 10 mm sides, the made line 16 pt up in 12 pt lines on 1.3 and the fold word 18 pt above the fold, in pt, from SeatingPaper's CARDS_STYLE. */
const SIDE_PT = (10 / 25.4) * 72;
const MADE_BOTTOM_PT = 16;
const MADE_LINE_PT = 12 * 1.3;
const FOLD_WORD_PT = 18;

/** A line on 1.1, as the card sets it; a line with an East Asian letter, which comes from Noto Sans CJK, measured 1.175 em in the render service (423 pt for five lines at 72 pt, 7 Dec 2026). */
const LINE_EM = 1.1;
const EAST_ASIAN_LINE_EM = 423 / 5 / 72;

/** A Han or kana letter is a whole em in Noto Sans CJK, and a Hangul syllable 0.92 em: the render service sets eight to a line at 72 pt on A4 (qa8, 12 Dec 2026). Any other letter stands in at 0.6 em here, where the API measures each one. */
const EAST_ASIAN_EM = 1;
const HANGUL_EM = 0.92;
const OTHER_EM = 0.6;
const HANGUL = /\p{Script=Hangul}/u;

const EAST_ASIAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const BREAKS =
  /(?<=[\s-])|(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])|(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])/u;

const letters = (text: string): string[] =>
  Array.from(
    new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
    (s) => s.segment,
  );

const em = (one: string): number =>
  HANGUL.test(one) ? HANGUL_EM : EAST_ASIAN.test(one) ? EAST_ASIAN_EM : OTHER_EM;

const ems = (text: string): number => letters(text).reduce((sum, one) => sum + em(one), 0);

/** How many lines a name takes at a size, breaking as LineBreaks does: after a space or a hyphen and beside an East Asian letter, and inside a word wider than the line, at the edge. */
export function nameLines(name: string, pt: number, across: number): number {
  let lines = 1;
  let used = 0;

  for (const piece of name.split(BREAKS)) {
    const inked = ems(piece.trimEnd()) * pt;
    if (used > 0 && used + inked > across) {
      lines += 1;
      used = 0;
    }
    if (inked <= across) {
      used += ems(piece) * pt;
      continue;
    }
    for (const one of letters(piece)) {
      const wide = ems(one) * pt;
      if (used > 0 && used + wide > across && one.trim() !== '') {
        lines += 1;
        used = 0;
      }
      used += wide;
    }
  }

  return lines;
}

/** The height a half leaves the name, centred in it: clear of the made line on the bottom half and of the fold word on the top one, the same size on both. */
export function nameRoom(paper: CardPaper, madeLines = 1): number {
  const end = Math.max(FOLD_WORD_PT, MADE_BOTTOM_PT + MADE_LINE_PT * madeLines);

  return PAPER[paper].height / 2 - 2 * end;
}

/** How tall a name is from its first line's letters to its last line's: every line but the last, then the last one's em, as a letter never reaches past its em. */
export function nameHeight(name: string, pt: number, paper: CardPaper): number {
  const across = PAPER[paper].width - 2 * SIDE_PT;
  const line = EAST_ASIAN.test(name) ? EAST_ASIAN_LINE_EM : LINE_EM;

  return ((nameLines(name, pt, across) - 1) * line + 1) * pt;
}

/** The size a card's name prints at: its own size, or the largest smaller one at which every line fits each half; past 48 pt there is none smaller. */
export function cardNamePt(name: string, paper: CardPaper, madeLines = 1): CardNamePt {
  const room = nameRoom(paper, madeLines);
  const own = letters(name).length > 14 ? 1 : 0;
  const sizes = CARD_NAME_PT.slice(own);

  return sizes.find((pt) => nameHeight(name, pt, paper) <= room) ?? 48;
}
