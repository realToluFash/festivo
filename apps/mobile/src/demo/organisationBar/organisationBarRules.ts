import { atAccessibilitySizes, capUnderTitle, titleSize } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';

/** How long the demo's loading state reads invitations and join offers before the fields appear. */
export const READ_MS = 2400;

export type Reading = 'none' | 'held' | 'timed';

/** `?state=loading` reads for READ_MS then shows the fields; `&hold=1` keeps it reading, to press Sign out at leisure. */
export function readingOf(state: string | undefined, hold: string | undefined): Reading {
  if (state !== 'loading') return 'none';

  return hold === '1' ? 'held' : 'timed';
}

/** The step is 3 of 4 after an email sign-up, and 1 of 2 after Google or Apple, as today. */
export function barStep(short: boolean): readonly [number, number] {
  return short ? [1, 2] : [3, 4];
}

/** The room the name keeps beside Sign out, grown with the text, so Sign out wraps under before a word of the name breaks. */
export function nameBasis(fontScale: number): number {
  return tokens.space6xl * 3 * fontScale;
}

/** `SecondaryButton` takes off its own sides from the room it is given, but a paired one is wider at each. */
export function signOutRoom(bar: number): number {
  return Math.max(0, bar - 2 * (tokens.spaceXxl - tokens.spaceXl));
}

/** From the first accessibility size a docked bar and foot can leave a phone no room for a field, less still with the keys up. */
export function scrollsWhole(fontScale: number): boolean {
  return atAccessibilitySizes(fontScale);
}

/** The most any word of the step grows to, bar and page alike: what the app's page titles draw at. */
export function stepCap(fontScale: number): number | null {
  return scrollsWhole(fontScale) ? titleSize(tokens.typeTitleFrame.size, fontScale) : null;
}

/** What the scrolling page adds under Continue, over its own foot, to end where a docked foot would: clear of a phone's home indicator, and nothing in a sheet. */
export function pageTail(safeBottom: number, inSheet: boolean): number {
  return inSheet ? 0 : Math.max(0, safeBottom - tokens.spaceXl);
}

/** The most a text input of `size` may grow under the step's cap: an input takes no cap from the page around it. */
export function inputGrowth(size: number, fontScale: number): number | undefined {
  const cap = stepCap(fontScale);

  return cap == null ? undefined : capUnderTitle(cap, size);
}

/** The room a country's name has in the picker's field, beside its chevron. */
export function countryNameRoom(
  width: number,
  field: { borderWidth: number; paddingHorizontal: number; gap: number; chevron: number },
): number {
  const taken = 2 * (field.borderWidth + field.paddingHorizontal) + field.gap + field.chevron;

  return Math.max(0, width - taken);
}
