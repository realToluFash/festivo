import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';

export type PlanLang = 'en' | 'es' | 'fr' | 'pt';

const LANGS: readonly PlanLang[] = ['en', 'es', 'fr', 'pt'];

export function planLangOf(raw: string | null): PlanLang {
  return LANGS.find((one) => one === raw?.slice(0, 2)) ?? 'en';
}

const SHIPPED = { en, es, fr, pt } as const;

export interface PlanWords {
  pill: string;
  leave: string;
  drop: string;
  none: string;
  one: string;
  row: (row: number) => string;
}

/** The pill and both actions as the product ships them in each language; only the rows sc-183965 adds take them. */
export function planWords(lang: PlanLang): PlanWords {
  const shipped = SHIPPED[lang].guestImport;

  return {
    pill: shipped.kinds.noCode,
    leave: shipped.fix.phoneEmpty,
    drop: shipped.fix.drop,
    row: (row) => shipped.row.replace('{{row, number}}', new Intl.NumberFormat(lang).format(row)),
    one: shipped.sentence.phoneInvalid,
    none: shipped.sentence.phoneInvalidMultiple,
  };
}
