import { scrollTopAt } from '../../kit/checkSettle.ts';
import { HEAD_SCROLLS_FROM } from '../../layout/titleFit.ts';

/** Room under the check's foot where it rests on one page, as under the message box (sc-216731). */
export const CHECK_REST = 22;

/** Where a stream that ends in a held block opens: at the block's top when it is taller than the view, else at the end. */
export function heldAt(view: {
  content: number;
  height: number;
  held: number | null;
}): number | 'end' {
  const { content, height, held } = view;
  if (held == null || height === 0) return 'end';
  return scrollTopAt({ top: held, content, height });
}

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
