import { useCallback, useEffect, useRef, useState } from 'react';

type FocusOptions = { stay?: boolean; onlyIfBodyFocused?: boolean };
type Pending = { key: string } & FocusOptions;

/** Focus moves to the `[data-focus]` element `focus` names once it is in `root` and out of `inert`, trying again on every render, on `shown`, and whenever `root`'s content changes, so a pane that loads its own heading still receives it. With `stay`, focus lands without scrolling to it, for a pane whose host has scrolled away (sc-149332). */
export function useDeskFocus<T extends HTMLElement>() {
  const root = useRef<T>(null);
  const pending = useRef<Pending | null>(null);
  const [, setFocusTick] = useState(0);

  const focus = useCallback((key: string, options?: FocusOptions) => {
    pending.current = { key, ...options };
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
      attributeFilter: ['hidden', 'inert'],
    });

    return () => watch.disconnect();
  });

  return { root, focus, shown };
}

function land(root: HTMLElement, pending: { current: Pending | null }): boolean {
  if (pending.current == null) return true;
  const { key, stay = false, onlyIfBodyFocused } = pending.current;
  if (onlyIfBodyFocused && document.activeElement !== document.body) {
    pending.current = null;
    return true;
  }

  const target = [...root.querySelectorAll<HTMLElement>(`[data-focus="${key}"]`)].find(
    (element) => element.closest('[hidden], [inert]') == null,
  );
  if (target == null) return false;
  pending.current = null;
  target.focus({ preventScroll: stay });
  if (target instanceof HTMLTextAreaElement)
    target.setSelectionRange(target.value.length, target.value.length);

  return true;
}
