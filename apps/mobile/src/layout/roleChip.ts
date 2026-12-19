import type { PlatformOSType } from 'react-native';

import { dotKept, fitWidest, piecesOf, wholePixelRoom, wordsIn } from './textSize.ts';

/** The role chip's size at the default text size; it never draws smaller. */
export const ROLE_CHIP = 13;

/** The chip's padding on each side of its words. */
export const CHIP_PADDING = 11;

/** Instrument Sans's space is a quarter of its size. */
export const CHIP_SPACE = 0.25;

/** Not Platform.OS: each piece is drawn as its own Text, so the chip splits after a hyphen on every OS, Android included, where `piecesOf` would keep the word whole. */
const SPLIT_AFTER_HYPHENS = 'ios';

/** `Owner ·` stays one piece so no line starts with · (sc-92250); a hyphen stays on the piece before it, split as every label is (sc-126524). Words are taken a space at a time because `wordsIn` keeps one of each, and a name may say a word twice. */
export function chipPieces(line: string): { piece: string; endsWord: boolean }[] {
  return dotKept(line)
    .split(' ')
    .flatMap((run) => wordsIn([run]))
    .flatMap((word) => {
      const parts = piecesOf(word, SPLIT_AFTER_HYPHENS);

      return parts.map((piece, at) => ({ piece, endsWord: at === parts.length - 1 }));
    });
}

/** The chip's size from `start`, the Font size step's own: stepped down only as far as keeps its widest piece whole in `room`, never under the default (sc-131075, sc-134573). */
export function chipSize(start: number, widestAtStart: number, room: number): number {
  return fitWidest(ROLE_CHIP, start, widestAtStart, room);
}

/** The room the chip's words have in `words`, the card's words' width: cut to whole pixels only on Android, whose rounding it covers, as `useWholeWords` does (sc-131074). */
export function chipRoom(words: number, os: PlatformOSType, pixelRatio: number): number {
  const slot = words - 2 * CHIP_PADDING;

  return os === 'android' ? wholePixelRoom(slot, pixelRatio) : slot;
}
