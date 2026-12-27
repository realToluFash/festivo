import { type FocusEvent, type RefObject, useEffect } from 'react';

import { revealAbove } from '../../../shellScroll.ts';

/** Scrolls only for a keyboard's focus: moving the page under a press would lose the click. */
function revealAboveFoot(target: Element | null, foot: HTMLElement | null): void {
  if (target == null || foot == null || foot.contains(target)) return;
  if (!target.matches(':focus-visible') || getComputedStyle(foot).position !== 'sticky') return;

  const gap = parseFloat(getComputedStyle(foot).getPropertyValue('--spaceSm')) || 0;
  revealAbove(target, foot, gap);
}

/** Keeps the focused control clear of a sticky foot (WCAG 2.2 SC 2.4.11), as focus moves and as the foot or the content around it changes size. */
export function useAboveFoot(foot: RefObject<HTMLElement | null>): (event: FocusEvent) => void {
  useEffect(() => {
    const bar = foot.current;
    const content = bar?.parentElement;
    if (bar == null || content == null || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      const held = document.activeElement;
      if (content.contains(held)) revealAboveFoot(held, bar);
    });
    observer.observe(bar);
    observer.observe(content);

    return () => observer.disconnect();
  }, [foot]);

  return (event) => revealAboveFoot(event.target, foot.current);
}
