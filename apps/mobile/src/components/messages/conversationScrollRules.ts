import { HEAD_SCROLLS_FROM } from '../../layout/titleFit.ts';
import { tokens } from '../../theme/tokens.ts';

export function conversationScrollsWhole(phone: boolean, fontScale: number): boolean {
  return phone && fontScale >= HEAD_SCROLLS_FROM;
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

/** How tall Write your answer may grow: pinned, to its own cap; in the one scroll with the keys up, to the room above them less the reply notice's line, so it scrolls inside itself and keeps the line being edited beside Send; with them down, as tall as its draft (sc-193359). */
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
