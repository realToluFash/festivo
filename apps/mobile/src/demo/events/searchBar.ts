import type { CoverLayout } from '../../components/TodayCover.tsx';
import { keysOver, type Rect } from '../../kit/keyboard.ts';

/** sc-201410: whether the bottom navigation is hidden while Search has the on-screen keyboard: on an Android phone in portrait only. `screen` is the whole screen, as the window can shrink above the keyboard and then be wider than it is tall. */
export function barAwayForSearch(
  os: string,
  layout: CoverLayout,
  screen: { width: number; height: number },
  searchKeysUp: boolean,
): boolean {
  return searchKeysUp && os === 'android' && layout === 'phone' && screen.height > screen.width;
}

export interface SearchRest {
  /** Where the list scrolls to. */
  to: number;
  /** The least the list's content is tall, so it can scroll there with few results or none. */
  minHeight: number;
  /** What the keyboard covers of the list's foot: nothing where the window has shrunk above it. */
  covered: number;
}

/** Where Search rests while it is typed in, `gap` under the top of the list. `boxY`, the top of the field's border, is in the list's content; `list` and `keyboardTop` are in the window. */
export function searchRest(
  boxY: number,
  gap: number,
  list: Rect,
  keyboardTop: number | null,
): SearchRest {
  const to = Math.max(0, boxY - gap);

  return { to, minHeight: to + list.height, covered: keysOver(list, keyboardTop) };
}
