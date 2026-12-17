import type { BarSides } from '../../components/messages/barTitlePlace.ts';

/** A guest's name the phone's bar cannot hold on one line beside Back goes under the bar, whole (sc-3976, #188096). */
export function titleUnderBar(sides: BarSides, gap: number): boolean {
  return sides.nav > 0 && sides.title > sides.nav - sides.left - 2 * gap;
}
