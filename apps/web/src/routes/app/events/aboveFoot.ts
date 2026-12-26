import { type FocusEvent, type RefObject, useEffect } from 'react';

import { scrollBy, scrollContainer } from '../../../shellScroll.ts';

/** Scrolls only for a keyboard's focus: moving the page under a press would lose the click. */
export function revealAboveFoot(target: Element | null, foot: HTMLElement | null): void {
  if (target == null || foot == null || foot.contains(target)) return;
  if (!target.matches(':focus-visible') || getComputedStyle(foot).position !== 'sticky') return;

  const gap = parseFloat(getComputedStyle(foot).getPropertyValue('--spaceSm')) || 0;
  const distance = Math.ceil(
    target.getBoundingClientRect().bottom + gap - foot.getBoundingClientRect().top,
  );
  if (distance > 0) scrollBy(scrollContainer(target), distance);
}

/** Keeps the focused control clear of a sticky foot (WCAG 2.2 SC 2.4.11), as focus moves and as the foot grows. */
export function useAboveFoot(foot: RefObject<HTMLElement | null>): (event: FocusEvent) => void {
  useEffect(() => {
    const bar = foot.current;
    if (bar == null || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      const held = document.activeElement;
      if (bar.parentElement?.contains(held) === true) revealAboveFoot(held, bar);
    });
    observer.observe(bar);

    return () => observer.disconnect();
  }, [foot]);

  return (event) => revealAboveFoot(event.target, foot.current);
}
