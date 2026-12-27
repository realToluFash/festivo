export function scrollContainer(target: Element): HTMLElement | null {
  const card = target.closest<HTMLElement>(
    '.shell-content.is-card, .today.desk.ev > .desk-main > .desk-page',
  );

  return card != null && getComputedStyle(card).overflowY === 'auto' ? card : null;
}

export function scrollBy(scroller: HTMLElement | null, distance: number): void {
  if (scroller == null) window.scrollBy(0, distance);
  else scroller.scrollTop += distance;
}

/** Scrolls until the target and its focus ring sit `gap` above a bar pinned to the bottom, or its top shows where it is too tall. */
export function revealAbove(target: Element, bar: HTMLElement, gap = 0): void {
  const scroller = scrollContainer(target);
  const barTop = bar.getBoundingClientRect().top;
  const room = barTop - (scroller?.getBoundingClientRect().top ?? 0);
  if (room <= 0) return;

  const bounds = target.getBoundingClientRect();
  const { outlineWidth, outlineOffset } = getComputedStyle(target);
  const ring = Math.max(0, (parseFloat(outlineWidth) || 0) + (parseFloat(outlineOffset) || 0));
  const height = Math.min(bounds.height + 2 * ring + gap, room);
  const covered = Math.ceil(bounds.top - ring + height - barTop);
  if (covered > 0) scrollBy(scroller, covered);
}
