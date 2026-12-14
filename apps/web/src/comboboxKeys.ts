import {
  type KeyboardEvent,
  type MouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

function scrollToOption(optionIdPrefix: string, index: number): void {
  const row = document.getElementById(`${optionIdPrefix}${index}`);
  if (row == null) return;

  if (index === 0 && row.parentElement != null) row.parentElement.scrollTop = 0;
  row.scrollIntoView?.({ block: 'nearest' });
}

/** Focus stays in the input and `aria-activedescendant` names the active option, so the options themselves never hear a key. */
export function useComboboxKeys({
  count,
  onPick,
  onEscape,
  onEnter,
  optionIdPrefix,
  filterText,
}: {
  count: number;
  onPick: (index: number) => void;
  onEscape: () => void;
  onEnter?: () => void;
  optionIdPrefix?: string;
  filterText?: string | null;
}) {
  const [active, setActiveRow] = useState(-1);
  const picking = active >= 0 && active < count;
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const over = useRef<number | null>(null);
  const keptFrom = useRef<number | null>(null);
  const keyed = useRef(false);

  useLayoutEffect(() => {
    if (optionIdPrefix != null && filterText != null) scrollToOption(optionIdPrefix, 0);
  }, [optionIdPrefix, filterText]);

  /** Bubble phase, so a row's own handler still sees the position before this move. */
  useEffect(() => {
    const track = (event: globalThis.MouseEvent): void => {
      pointer.current = { x: event.clientX, y: event.clientY };
    };
    document.addEventListener('mousemove', track);
    return () => document.removeEventListener('mousemove', track);
  }, []);

  const setActive = useCallback((index: number | ((index: number) => number)): void => {
    keyed.current = index !== -1;
    keptFrom.current = keyed.current ? over.current : null;
    setActiveRow(index);
  }, []);

  const close = useCallback((): void => {
    over.current = null;
    setActive(-1);
  }, [setActive]);

  function reach(index: number): void {
    keyed.current = false;
    keptFrom.current = null;
    setActiveRow(index);
  }

  function still(event: MouseEvent): boolean {
    const last = pointer.current;
    return last?.x === event.clientX && last.y === event.clientY;
  }

  /** sc-163970: only a pointer reaching another row takes back a key's choice; a scroll moving rows under it reaches none. */
  function pointAt(index: number) {
    return {
      onMouseMove: (event: MouseEvent) => {
        over.current = index;
        if (still(event)) {
          if (keyed.current) keptFrom.current = index;
          return;
        }
        pointer.current = { x: event.clientX, y: event.clientY };
        if (keptFrom.current === index) return;
        reach(index);
      },
      onMouseEnter: (event: MouseEvent) => {
        over.current = index;
        keptFrom.current = still(event) && keyed.current ? index : null;
      },
      onMouseLeave: (event: MouseEvent) => {
        if (over.current === index) over.current = null;
        if (!still(event) && keptFrom.current === index) keptFrom.current = null;
      },
    };
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && count > 0) {
      event.preventDefault();
      const next =
        event.key === 'ArrowDown' ? Math.min(active + 1, count - 1) : Math.max(active - 1, 0);
      setActive(next);
      if (next !== active && optionIdPrefix != null) scrollToOption(optionIdPrefix, next);
    } else if (event.key === 'Enter' && (picking || onEnter != null)) {
      event.preventDefault();
      if (picking) onPick(active);
      else onEnter?.();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onEscape();
    }
  }

  return { active: picking ? active : -1, setActive, close, onKeyDown, pointAt };
}
