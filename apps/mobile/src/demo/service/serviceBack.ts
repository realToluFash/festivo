import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';
import type { TabLanguage } from '../undoDock/undoDockRules.ts';

export const BACK_SIZE = 15;

/** The event page Service opened from, by the name its own tab has in the language; null draws the demo's plain Back. */
export function serviceBackOf(from: string | undefined, language: TabLanguage): string | null {
  if (from !== 'overview') return null;

  return (language === 'fr' ? fr : en).eventNav.overview;
}
