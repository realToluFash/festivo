import {
  FILTER_SIZES,
  type FilterSize,
  filterScale,
  keyOf,
} from '../filterSize/filterSizeRules.ts';
export {
  DOCK_FROM,
  LINE_SIZE,
  TAB_SIZE,
  UNTIL_SIZE,
  bandTextMax,
  footRoom,
  tabLabelSize,
  tabPad,
  tabSlot,
  undoDocks,
  wholeSize,
} from '../../layout/undoBand.ts';

export type UndoSize = FilterSize;
export type TabLanguage = 'en' | 'fr';
export type ServiceTab = 'next' | 'floor' | 'service' | 'team';

export const UNDO_SIZES = FILTER_SIZES;

export const TAB_WORDS: Readonly<Record<TabLanguage, Readonly<Record<ServiceTab, string>>>> = {
  en: { next: 'Next', floor: 'Floor', service: 'Service', team: 'Team' },
  fr: { next: 'Suivant', floor: 'Salle', service: 'Service', team: 'Équipe' },
};

export function undoSizeOf(raw: string | undefined): UndoSize {
  return keyOf(UNDO_SIZES, raw, 'device');
}

export function tabLanguageOf(raw: string | undefined): TabLanguage {
  return raw === 'fr' ? 'fr' : 'en';
}

export function undoScale(size: UndoSize, deviceScale: number): number {
  return filterScale(size, deviceScale);
}
