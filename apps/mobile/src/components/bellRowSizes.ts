/** A bell row's texts: the title 16, each line under it and the event-and-time line 13.5, Unread and Muted 12.5. */
export const ROW_TITLE = 16;
export const ROW_LINE = 13.5;
export const ROW_MARK = 12.5;

/** Main's line heights, as a share of each text's size; the marks keep the kit's. */
export const ROW_TITLE_LINE = 1.35;
export const ROW_LINE_LINE = 1.4;

/** What sits beside a mark's word: Unread's 8 dot and Muted's 14 glyph, each 6 from it. */
export const UNREAD_BESIDE = 8 + 6;
export const MUTED_BESIDE = 14 + 6;

/** The size the lines under a title cap at: the title drawn now, or the title at the text size until the one at this weight is measured, since a title read at another weight is not the one measured. */
export function rowUnder(
  titled: { weight: 'bold' | 'medium'; size: number } | null,
  weight: 'bold' | 'medium',
  fontScale: number,
): number {
  return titled?.weight === weight ? titled.size : ROW_TITLE * fontScale;
}
