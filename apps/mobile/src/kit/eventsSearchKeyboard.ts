import { keysOver, type Rect } from './keyboard.ts';

export function barAwayForSearch(
  os: string,
  phone: boolean,
  searchKeysUp: boolean,
  screen?: { width: number; height: number },
): boolean {
  return (
    searchKeysUp && os === 'android' && phone && (screen == null || screen.height > screen.width)
  );
}

/** The query whose every change brings Search back to its place: on a phone on its side only (sc-201460). Upright the list stays where it was scrolled (sc-201410). `screen` is the whole screen, as the window can shrink above the keyboard and then be wider than it is tall. */
export function editToFollow(
  typed: string,
  screen: { width: number; height: number },
): string | null {
  return screen.width > screen.height ? typed : null;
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
  fullHeight = list.height,
): SearchRest {
  const to = Math.max(0, boxY - gap);

  return {
    to,
    minHeight: to + Math.max(list.height, fullHeight),
    covered: keysOver(list, keyboardTop),
  };
}
