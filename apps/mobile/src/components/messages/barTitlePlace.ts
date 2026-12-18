export type BarSides = { nav: number; left: number; right: number; title: number };
export type BarTitlePlace = { left: number; right: number; centred: boolean; moved: boolean };

export function titleUnderBar(sides: BarSides, gap: number): boolean {
  return sides.nav > 0 && sides.title > sides.nav - sides.left - 2 * gap;
}

// Centred only while it fits; iOS's bar then gives it the free side rather than cutting it (sc-32077).
export function barTitlePlace(sides: BarSides, hasRight: boolean, gap: number): BarTitlePlace {
  const centredRoom = sides.nav - sides.left - Math.max(sides.left, sides.right) - 2 * gap;
  const fits = sides.nav === 0 || sides.title <= centredRoom;
  if (fits)
    return {
      left: sides.left + gap,
      right: Math.max(sides.left, sides.right) + gap,
      centred: true,
      moved: false,
    };
  return { left: sides.left + gap, right: gap, centred: false, moved: hasRight };
}

export function actionBesideBack(
  sides: BarSides,
  gap: number,
  inset: number,
  contactLine = false,
): boolean {
  return !contactLine && sides.nav > 0 && sides.left + gap + sides.right <= sides.nav - 2 * inset;
}

export function nameUnderBar(sides: BarSides, gap: number, hasAction: boolean): boolean {
  return titleUnderBar(hasAction ? { ...sides, left: sides.left + sides.right } : sides, gap);
}
