import { type RefObject, useEffect } from 'react';

import { EDGE_PX, type ShortWindowEdge } from './messagesShortWindow.ts';

/** Opens a check with one control just inside its pane's bottom edge and the focus one press away from it (sc-207881). */
export function useShortWindowEdge(
  card: RefObject<HTMLElement | null>,
  edge: ShortWindowEdge | undefined,
): void {
  useEffect(() => {
    const check = card.current;
    const pane = check?.parentElement?.closest<HTMLElement>('.mg-stream');

    if (edge == null || check == null || pane == null) return undefined;

    const controls = [...check.querySelectorAll('button')];
    const send = controls.findIndex((one) => one.classList.contains('mg-go'));
    const target = controls[edge === 'forward' ? send : send - 1];
    const from = controls[edge === 'forward' ? send - 1 : send];
    let live = true;

    from?.focus({ preventScroll: true });
    void Promise.allSettled([
      document.fonts?.ready,
      ...(check.getAnimations?.() ?? []).map((one) => one.finished),
    ]).then(() => {
      if (!live || target == null || document.activeElement !== from) return;

      pane.scrollTop +=
        target.getBoundingClientRect().bottom - (pane.getBoundingClientRect().bottom - EDGE_PX);
    });

    return () => {
      live = false;
    };
  }, [card, edge]);
}
