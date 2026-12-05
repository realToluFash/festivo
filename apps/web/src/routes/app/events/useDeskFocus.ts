import { useCallback, useEffect, useRef, useState } from 'react';

/** Focus moves to the `[data-focus]` element `focus` names once it is in `root` and out of `inert`, trying again on every render and on `shown`. */
export function useDeskFocus<T extends HTMLElement>() {
  const root = useRef<T>(null);
  const pending = useRef<string | null>(null);
  const [, setFocusTick] = useState(0);

  const focus = useCallback((key: string) => {
    pending.current = key;
    setFocusTick((n) => n + 1);
  }, []);
  const shown = useCallback(() => {
    if (pending.current != null) setFocusTick((n) => n + 1);
  }, []);

  useEffect(() => {
    const key = pending.current;
    if (key == null) return;

    const target = root.current?.querySelector<HTMLElement>(`[data-focus="${key}"]`);
    // A closing dialog's page stays inert until the render after, and focus() does nothing there.
    if (target == null || target.closest('[inert]') != null) return;
    pending.current = null;
    target.focus();
    if (target instanceof HTMLTextAreaElement)
      target.setSelectionRange(target.value.length, target.value.length);
  });

  return { root, focus, shown };
}
