import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';

/** Service's Show switch (sc-159873): the product's four with service.manage, Plan and List without, in the four languages' words so the longest rows can be checked. */

export type ShowView = 'going' | 'plan' | 'list' | 'team';

export const SHOW_LANGS = ['en', 'es', 'fr', 'pt'] as const;

export type ShowLang = (typeof SHOW_LANGS)[number];

export const SHOW_WORDS: Record<ShowLang, Record<ShowView | 'show', string>> = {
  en: { show: en.service.room.show, ...en.service.room.view },
  es: { show: es.service.room.show, ...es.service.room.view },
  fr: { show: fr.service.room.show, ...fr.service.room.view },
  pt: { show: pt.service.room.show, ...pt.service.room.view },
};

export function showLangOf(raw: string | null | undefined): ShowLang {
  return SHOW_LANGS.find((lang) => lang === raw) ?? 'en';
}

export function showViews(manage: boolean): readonly ShowView[] {
  return manage ? ['going', 'plan', 'list', 'team'] : ['plan', 'list'];
}
