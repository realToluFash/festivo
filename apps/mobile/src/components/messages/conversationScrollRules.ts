import type { PlatformOSType } from 'react-native';

import { androidDp, drawsBelowScale, textLineHeight } from '../../layout/textSize.ts';
import { HEAD_SCROLLS_FROM } from '../../layout/titleFit.ts';
import { tokens } from '../../theme/tokens.ts';

/** On a phone from 1.35, and in portrait at every size on a phone whose whole window is under 660 tall (sc-193359); without a window, by text size alone. `window` is the one held from before the keys came up, so they never switch it. */
export function conversationScrollsWhole(
  phone: boolean,
  fontScale: number,
  window?: { width: number; height: number },
): boolean {
  if (!phone) return false;

  return (
    fontScale >= HEAD_SCROLLS_FROM ||
    (window != null && window.height > window.width && window.height < SHORT_PHONE_BELOW)
  );
}

export const SHORT_PHONE_BELOW = 660;

/** The whole window, before the system bars: Android's window stops short of its status and navigation bars, so there it is the screen's; iOS's window already runs under them (sc-193359). */
export function fullWindow(
  os: PlatformOSType,
  window: { width: number; height: number },
  screen: { width: number; height: number },
): { width: number; height: number } {
  return os === 'android' ? { width: screen.width, height: screen.height } : window;
}

/** Where the one scroll goes so the composer's foot meets the foot of what is shown above the keys, or null when it is already in view (sc-193359). `box` is the composer inside the scroll's content, `shown` how far the content is scrolled. */
export function composerInView(
  box: { y: number; height: number },
  viewport: number,
  shown: number,
): number | null {
  const foot = box.y + box.height + FOOT_ROOM;

  return foot > shown + viewport ? Math.max(0, foot - viewport) : null;
}

const FOOT_ROOM = tokens.spaceMd;

/** How tall Write your answer may grow: pinned, see `pinnedAnswerCap`; in the one scroll with the keys up, to the room above them less the reply notice's line, so it scrolls inside itself and keeps the line being edited beside Send; with them down, as tall as its draft (sc-193359). */
export function answerCap(
  whole: boolean,
  typing: boolean,
  viewport: number,
  floor: number,
): number | undefined {
  if (!whole) return PINNED_CAP;
  if (!typing || viewport === 0) return undefined;

  return Math.max(floor, viewport - NOTICE_ROOM);
}

const PINNED_CAP = 140;
const NOTICE_ROOM = 48;

/** How tall Write your answer may grow in the pinned arrangement: 140, and with the keys up no more than `room`, the height the transcript and the field share above them, less one full transcript line, and never under one line (sc-193359). */
export function pinnedAnswerCap(
  typing: boolean,
  room: number,
  os: PlatformOSType,
  fontScale: number,
): number {
  if (!typing || room <= 0) return PINNED_CAP;

  return Math.min(PINNED_CAP, Math.max(tokens.sizeHit, room - transcriptLineRoom(os, fontScale)));
}

const MESSAGE_LINE = { size: 15.5, wholeLines: 1.45, scales: true, lineAsDrawn: false } as const;

/** A message's line as `Text` draws it in the transcript, with the pinned transcript's padding above and below it: 23 + 20 at the default size. */
export function transcriptLineRoom(os: PlatformOSType, fontScale: number): number {
  const given = textLineHeight(os, fontScale, MESSAGE_LINE) ?? 0;
  const drawn = drawsBelowScale(os, fontScale) ? androidDp(given, fontScale) : given * fontScale;

  return Math.round(drawn) + 2 * tokens.spaceMd;
}
