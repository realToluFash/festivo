import { HEAD_SCROLLS_FROM } from '../layout/titleFit.ts';

/** What New message's conversation remembers of the check: whether the host dragged it, and whether a press on it has failed, so a retry waiting after a failure stays where the failure left it (sc-137714, qa6's #144123 on sc-134695); and where Send was last refused (sc-31556). */
export type Hold = { dragged: boolean; failed: boolean; refusedAt: RefusedAt | null };

/** Where the line of a refused Send is: beside To, at the composer's head (the line over it, or the Subject's), at its end under the Message, or Soirely's stop refusal in the conversation above them all. */
export type RefusedAt = 'to' | 'head' | 'end' | 'stop';

export const HOLD_STARTS: Hold = { dragged: false, failed: false, refusedAt: null };

export type HoldEvent =
  | { kind: 'drag'; kept: boolean }
  | { kind: 'holdChanged' }
  | { kind: 'settleAfresh'; refusedAt: RefusedAt | null }
  | { kind: 'sendPressed' }
  | { kind: 'refused'; at: RefusedAt }
  | { kind: 'written' }
  | { kind: 'audienceChanged' }
  | { kind: 'stays' }
  | { kind: 'pressFailed' }
  | { kind: 'pressAgain' };

/** Only a drag made while the check is held, or while the whole page scrolls, is kept, and a check opening drops it, so a drag while writing never keeps a check from opening at its top. A press failing drops the drag, as its line shows at the check's end; pressing again keeps both. Each refused Send drops the drag and takes the page to its line, until the words change; a change to To or its channels lets go of the line and leaves the page where it is. */
export function holdAfter(hold: Hold, event: HoldEvent): Hold {
  switch (event.kind) {
    case 'drag':
      return { ...hold, dragged: event.kept, refusedAt: null };
    case 'settleAfresh':
      return { ...hold, dragged: false, refusedAt: event.refusedAt };
    case 'sendPressed':
      return { ...hold, refusedAt: null };
    case 'refused':
      return { ...hold, dragged: false, refusedAt: event.at };
    case 'written':
      return hold.refusedAt === 'to' ? hold : { ...hold, refusedAt: null };
    case 'audienceChanged':
      return hold.refusedAt == null || hold.refusedAt === 'to'
        ? hold
        : { ...hold, dragged: true, refusedAt: null };
    case 'stays':
      return { ...hold, dragged: true, refusedAt: null };
    case 'holdChanged':
      return HOLD_STARTS;
    case 'pressFailed':
      return { dragged: false, failed: true, refusedAt: null };
    case 'pressAgain':
      return hold;
  }
}

/** Where a settle takes New message's conversation: its end, the top of the check held there, or nowhere, as the check stays where the host dragged it (sc-126757, sc-137714). A held check whose press failed settles at its end, so the line under its buttons shows over the composer and the keys, and stays there while a retry waits. On a phone on its side with the keys up the whole page scrolls: a drag up to To stays there while writing too, and `footTop` is the composer's head, its refusal line first, and `toHead` is To's row with the line refusing it, until the next drag or press of Send (sc-31556). */
export type SettleTo = 'end' | 'checkTop' | 'footTop' | 'toHead' | 'refusalTop' | 'stays';

export function settleTo({
  heldAtTop,
  hold,
  measured,
  sideways,
}: {
  heldAtTop: boolean;
  hold: Hold;
  measured: boolean;
  /** The whole page scrolls; `footFirst` while the Subject is typed. A refusal's place wins over it, as Send moves the focus only after it settles. */
  sideways?: { footFirst: boolean } | undefined;
}): SettleTo {
  if ((heldAtTop || sideways != null) && hold.dragged) return 'stays';
  if (!heldAtTop && sideways != null) {
    if (hold.refusedAt === 'to') return 'toHead';
    if (hold.refusedAt === 'stop') return 'refusalTop';
    if (hold.refusedAt === 'head') return 'footTop';
    if (hold.refusedAt === null && sideways.footFirst) return 'footTop';
  }
  if (hold.failed) return 'end';

  return heldAtTop && measured ? 'checkTop' : 'end';
}

export function scrollTopAt({
  top,
  content,
  height,
}: {
  top: number;
  content: number;
  height: number;
}): number {
  return Math.min(top, Math.max(content - height, 0));
}

export function subjectTopAt(
  footAt: number,
  footHeight: number,
  composerHeight: number | null,
): number {
  return composerHeight == null ? footAt : Math.max(footAt, footAt + footHeight - composerHeight);
}

export function messageFootScrollTop(content: number, height: number, under: number): number {
  return Math.max(0, content - under - height);
}

/** How far the whole page scrolls for a refusal beside To: To's row at the top of the room, or on until its line sits at the room's foot when the row is too tall to show both (ux, #153894 on sc-31556). `lineFoot` is from the row's top. */
export function toHeadAt({
  top,
  lineFoot,
  content,
  height,
}: {
  top: number;
  lineFoot: number;
  content: number;
  height: number;
}): number {
  return scrollTopAt({ top: Math.max(top, top + lineFoot - height), content, height });
}

/** Room under the check's foot where it rests on one page, as under the message box (sc-216731). */
export const CHECK_REST = 22;

/** On a tablet on its side To and the message box leave larger text no room for the check, so the three scroll as one page (sc-216731). */
export function checkScrollsWhole(landscape: boolean, checking: boolean, fontScale: number) {
  return landscape && checking && fontScale >= HEAD_SCROLLS_FROM;
}

/** Where that page rests: at the check's top, or with its foot in view once Send's outcome is under it. Null until measured. */
export function checkPageAt(view: {
  content: number;
  height: number;
  streamAt: number;
  held: { top: number; foot: number } | null;
  atFoot: boolean;
}): number | null {
  const { content, height, streamAt, held, atFoot } = view;
  if (held == null || height === 0 || content === 0) return null;
  const top = atFoot
    ? Math.max(0, streamAt + held.foot + CHECK_REST - height)
    : streamAt + held.top;

  return scrollTopAt({ top, content, height });
}

/** Where that page keeps the message box while it is written in: its end above the keys, or its Subject when that is the field and the box is taller than the view. */
export function writingPageAt(view: {
  content: number;
  height: number;
  footAt: number;
  subject: boolean;
}): number | null {
  const { content, height, footAt, subject } = view;
  if (height === 0 || content === 0) return null;
  return scrollTopAt({ top: subject ? footAt : content, content, height });
}
