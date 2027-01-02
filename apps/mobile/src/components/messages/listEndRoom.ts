import { tokens } from '../../theme/tokens.ts';

/** The room under a phone Messages list's last row: clear of the floating tab bar, and of the pinned composer when there is one, by 16 each, as the demo draws it (sc-196444). `underTabs` is how far the bar reaches up over the list; `pinned` the composer's measured height, or null when it follows the last row inside the scroll. */
export function listEndRoom(underTabs: number, pinned: number | null): number {
  const clearOfTabs = underTabs + tokens.spaceXl;

  return pinned == null ? clearOfTabs : clearOfTabs + pinned + tokens.spaceXl;
}
