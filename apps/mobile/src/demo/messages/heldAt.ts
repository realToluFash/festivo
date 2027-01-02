import { scrollTopAt } from '../../kit/checkSettle.ts';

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

/** Where a check that scrolls as one page with the bar and the message box rests: at its top, or with its foot at the page's foot and the box below it, as the product's follow-up does (sc-221370). */
export function heldOnPageAt(view: {
  content: number;
  height: number;
  held: number | null;
  streamAt: number;
  footAt: number;
}): number {
  const { content, height, held, streamAt, footAt } = view;
  if (height === 0) return 0;
  return held == null
    ? Math.max(0, footAt - height)
    : scrollTopAt({ top: streamAt + held, content, height });
}

/** Where a conversation that is one scroll opens: at its end, or at its top where the end would cut through the bar and the guest's name (sc-190507). */
export function wholeBarAt({ end, bar }: { end: number; bar: number }): number {
  return end < bar ? 0 : end;
}
