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
