export function emptyGuestCardRevealBy(
  headingTop: number,
  addGuestBottom: number,
  dockTop: number,
  gap = 8,
): number {
  const buttonReveal = addGuestBottom + gap - dockTop;
  const headingAndButtonFit = addGuestBottom - headingTop <= dockTop;

  return headingAndButtonFit ? Math.min(buttonReveal, headingTop) : buttonReveal;
}

export function guestRemovalNeedsReveal(
  targetTop: number,
  targetBottom: number,
  dockTop: number,
  devicePixelRatio: number,
): boolean {
  // Scroll clamping can leave a fraction of a device pixel above the reserved room.
  const visibleAtTop = targetBottom >= 1 / devicePixelRatio;

  return dockTop > 0 && !visibleAtTop && targetBottom > targetTop;
}

export function guestListRevealBy(
  targetTop: number,
  targetBottom: number,
  dockTop: number,
  isFilteredEmpty: boolean,
  devicePixelRatio: number,
): number {
  if (!guestRemovalNeedsReveal(targetTop, targetBottom, dockTop, devicePixelRatio)) return 0;

  return isFilteredEmpty ? targetTop : Math.max(targetTop, targetBottom - dockTop);
}
