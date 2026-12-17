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
