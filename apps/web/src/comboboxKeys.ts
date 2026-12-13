import { type KeyboardEvent, type MouseEvent, useCallback, useRef, useState } from 'react';

/** Focus stays in the input and `aria-activedescendant` names the active option, so the options themselves never hear a key. */
export function useComboboxKeys({
  count,
  onPick,
  onEscape,
  onEnter,
}: {
  count: number;
  onPick: (index: number) => void;
  onEscape: () => void;
  onEnter?: () => void;
}) {
  const [active, setActiveRow] = useState(-1);
  const picking = active >= 0 && active < count;
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const over = useRef<number | null>(null);
  const keptFrom = useRef<number | null>(null);

  const setActive = useCallback((index: number): void => {
    keptFrom.current = null;
    setActiveRow(index);
  }, []);

  function key(move: (index: number) => number): void {
    keptFrom.current = over.current;
    setActiveRow(move);
  }

  /** sc-163970: after a key moves the active row, only a pointer reaching a different row takes it back. */
  function pointAt(index: number) {
    return {
      onMouseMove: (event: MouseEvent) => {
        const last = pointer.current;
        if (last?.x === event.clientX && last.y === event.clientY) return;
        pointer.current = { x: event.clientX, y: event.clientY };
        over.current = index;
        if (keptFrom.current === index) return;
        setActive(index);
      },
      onMouseLeave: () => {
        if (over.current === index) over.current = null;
      },
    };
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown' && count > 0) {
      event.preventDefault();
      key((index) => Math.min(index + 1, count - 1));
    } else if (event.key === 'ArrowUp' && count > 0) {
      event.preventDefault();
      key((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && (picking || onEnter != null)) {
      event.preventDefault();
      if (picking) onPick(active);
      else onEnter?.();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onEscape();
    }
  }

  return { active: picking ? active : -1, setActive, onKeyDown, pointAt };
}
