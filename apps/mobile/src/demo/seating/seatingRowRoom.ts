import { tokens } from '../../theme/tokens.ts';

export const SECTION_SWATCH = 20;
/** Where a section's words start: its swatch and the row's gap. */
export const SECTION_INSET = SECTION_SWATCH + tokens.spaceLg;

/** Drawn widths: the row's own, the widest word of the name and of the line under it, and Edit's label. */
export interface SectionRowWidths {
  row: number;
  word: number;
  edit: number;
}

const whole = (width: number) => Math.ceil(width) + 1;

/** Whether Edit sits beside a section's words: they keep room for their widest word. True until measured (sc-209767). */
export function editBeside({ row, word, edit }: SectionRowWidths): boolean {
  if (row === 0 || word === 0 || edit === 0) return true;
  const taken = SECTION_INSET + tokens.spaceLg + Math.max(tokens.sizeHitPhonePrimary, whole(edit));

  return whole(word) <= row - taken;
}
