export interface BesideAt {
  under: boolean;
  besideTitle: boolean;
  action: boolean;
  detail: boolean;
  detailActions: boolean;
}

/** sc-191337: a name that wraps under the bar with no contact line keeps More actions at the end of its first line, never on a row of its own. */
export function moreBesideName(at: BesideAt): boolean {
  return at.under && at.besideTitle && at.action && !at.detail && !at.detailActions;
}

/** How far the target rises above the name so its centre meets the first line's; the head's padding takes it. */
export function targetLift(target: number, lineHeight: number): number {
  return Math.max(0, (target - lineHeight) / 2);
}

/** QA's reproduction: 60 characters as a reader counts them, diacritics included (sc-186366 #191315). */
export const LONG_NAME_60 = 'Adébáyọ̀ Olúwaseun Ọlátúnjí-Fáṣọlá Ìbírónkẹ́ Adéwùmí Ọ̀ṣúntókùn';
