/** Service's Show switch (sc-159873): the product's four with service.manage, Plan and List without, in the four languages' words so the longest rows can be checked. */

export type ShowView = 'going' | 'plan' | 'list' | 'team';

export const SHOW_LANGS = ['en', 'es', 'fr', 'pt'] as const;

export type ShowLang = (typeof SHOW_LANGS)[number];

export const SHOW_WORDS: Record<ShowLang, Record<ShowView | 'show', string>> = {
  en: { show: 'Show', going: 'How it’s going', plan: 'Plan', list: 'List', team: 'Team' },
  es: { show: 'Mostrar', going: 'Cómo va', plan: 'Plano', list: 'Lista', team: 'Personal' },
  fr: {
    show: 'Afficher',
    going: 'Où en est le service',
    plan: 'Plan',
    list: 'Liste',
    team: 'Équipe',
  },
  pt: {
    show: 'Mostrar',
    going: 'Como está a correr',
    plan: 'Planta',
    list: 'Lista',
    team: 'Equipa',
  },
};

export function showLangOf(raw: string | null | undefined): ShowLang {
  return SHOW_LANGS.find((lang) => lang === raw) ?? 'en';
}

export function showViews(manage: boolean): readonly ShowView[] {
  return manage ? ['going', 'plan', 'list', 'team'] : ['plan', 'list'];
}
