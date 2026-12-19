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
