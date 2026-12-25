export type BarSides = { nav: number; left: number; right: number; title: number };
export type BarTitlePlace = { left: number; right: number; centred: boolean; moved: boolean };

export function titleUnderBar(sides: BarSides, gap: number, inset: number): boolean {
  return sides.nav > 0 && sides.title > sides.nav - inset - sides.left - 2 * gap;
}

// Centred only while it fits; iOS's bar then gives it the free side rather than cutting it (sc-32077).
export function barTitlePlace(
  sides: BarSides,
  hasRight: boolean,
  gap: number,
  inset: number,
): BarTitlePlace {
  const mirror = inset + Math.max(sides.left, sides.right) + gap;
  const fits = sides.nav === 0 || sides.title <= sides.nav - 2 * mirror;
  if (fits) return { left: mirror, right: mirror, centred: true, moved: false };
  return { left: inset + sides.left + gap, right: gap, centred: false, moved: hasRight };
}

export function guestTitleSides(
  sides: BarSides,
  hasAction: boolean,
  gap: number,
  inset: number,
): { left: number; right: number } {
  return {
    left: inset + sides.left + gap,
    right: hasAction ? inset + sides.right + gap : gap,
  };
}

export function actionBesideBack(
  sides: BarSides,
  gap: number,
  inset: number,
  contactLine = false,
): boolean {
  return !contactLine && sides.nav > 0 && sides.left + gap + sides.right <= sides.nav - 2 * inset;
}

export function nameUnderBar(
  sides: BarSides,
  gap: number,
  inset: number,
  hasAction: boolean,
): boolean {
  const taken = hasAction ? sides.left + sides.right + inset : sides.left;
  return titleUnderBar({ ...sides, left: taken }, gap, inset);
}
