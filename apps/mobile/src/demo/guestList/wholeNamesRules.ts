import { tokens } from '../../theme/tokens.ts';

/** Beside the pinned heading's words: the bar's own sides, the reply's mark and the gap after it. */
export function headingRoom(bar: number, mark: number): number {
  return Math.max(0, bar - tokens.spaceXxl - tokens.spaceLg - mark - tokens.spaceSm);
}

/** A text no line breaks. */
export function oneLine(text: string): string {
  return text.replaceAll(' ', '\u00a0');
}
