import type { PlatformOSType } from 'react-native';

import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';
import { androidDp } from '../../layout/textSize.ts';
import { type TabLanguage, type UndoSize, undoScale } from '../undoDock/undoDockRules.ts';

export const BACK_SIZE = 15;

/** The event page Service opened from, by the name its own tab has in the language; null draws the demo's plain Back. */
export function serviceBackOf(from: string | undefined, language: TabLanguage): string | null {
  if (from !== 'overview') return null;

  return (language === 'fr' ? fr : en).eventNav.overview;
}

/** The size the app draws the link at: on an Android phone, and at Android's own sizes, on its non-linear font scaling (sc-145604). */
export function serviceBackSize(size: UndoSize, os: PlatformOSType, deviceScale: number): number {
  const scale = undoScale(size, deviceScale);
  const android =
    size === 'android180' || size === 'android200' || (size === 'device' && os === 'android');

  return android ? androidDp(BACK_SIZE, scale) : BACK_SIZE * scale;
}
