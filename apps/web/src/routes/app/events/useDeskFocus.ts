import { useCallback, useEffect, useRef, useState } from 'react';

/** Focus moves to the `[data-focus]` element `focus` names once it is in `root` and out of `inert`, trying again on every render, on `shown`, and whenever `root`'s content changes, so a pane that loads its own heading still receives it. */
/** `stay` lands focus without scrolling to it, for a pane whose host has scrolled away (sc-149332). */
type Pending = { key: string; stay: boolean };

export function useDeskFocus<T extends HTMLElement>() {
  const root = useRef<T>(null);
  const pending = useRef<Pending | null>(null);
  const [, setFocusTick] = useState(0);

  const focus = useCallback((key: string, { stay = false }: { stay?: boolean } = {}) => {
    pending.current = { key, stay };
    setFocusTick((n) => n + 1);
  }, []);
  const shown = useCallback(() => {
    if (pending.current != null) setFocusTick((n) => n + 1);
  }, []);

  useEffect(() => {
    const box = root.current;
    if (box == null || land(box, pending)) return;

    const watch = new MutationObserver(() => {
      if (land(box, pending)) watch.disconnect();
    });
    watch.observe(box, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['inert'],
    });

    return () => watch.disconnect();
  });

  return { root, focus, shown };
}

function land(root: HTMLElement, pending: { current: Pending | null }): boolean {
  if (pending.current == null) return true;
  const { key, stay } = pending.current;

  const target = root.querySelector<HTMLElement>(`[data-focus="${key}"]`);
  // A closing dialog's page stays inert until the render after, and focus() does nothing there.
  if (target == null || target.closest('[inert]') != null) return false;
  pending.current = null;
  target.focus({ preventScroll: stay });
  if (target instanceof HTMLTextAreaElement)
    target.setSelectionRange(target.value.length, target.value.length);

  return true;
}
