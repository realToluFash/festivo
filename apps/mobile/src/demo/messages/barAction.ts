import type { BarSides } from '../../components/messages/barTitlePlace.ts';

/** Once a guest's name wraps under the bar, More actions keeps the bar's end beside Back while it fits there, so it never sits on a row of its own (sc-3978, #191325). */
export function actionBesideBack(sides: BarSides, gap: number, inset: number): boolean {
  return sides.nav > 0 && sides.left + gap + sides.right <= sides.nav - 2 * inset;
}
