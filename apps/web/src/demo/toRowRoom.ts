import { type RefObject, useLayoutEffect, useState } from 'react';

/** The To row laid out at full width: the pill's words on one line and Assistant with its word. */
export const MEASURING = 'is-measuring';

/** True where the row at full width runs past its own edge, so Assistant gives way to its sparkle alone (sc-162660). */
export function rowIsTight(row: Pick<HTMLElement, 'scrollWidth' | 'clientWidth'>): boolean {
  return row.scrollWidth > row.clientWidth;
}

/** Measured at full width each time, so Assistant's word comes back as soon as it fits again. */
export function useToRowTight(row: RefObject<HTMLElement | null>, remeasure: string): boolean {
  const [tight, setTight] = useState(false);

  useLayoutEffect(() => {
    const element = row.current;

    if (element == null) return;

    const measure = (): void => {
      element.classList.add(MEASURING);
      const next = rowIsTight(element);

      element.classList.remove(MEASURING);
      setTight(next);
    };

    measure();

    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);

    observer.observe(element);

    return () => observer.disconnect();
  }, [row, remeasure]);

  return tight;
}
