import type { TFunction } from 'i18next';

import type { Picked } from '../../components/OrganisationPicker.tsx';

/** sc-200777's settled words, the French with its non-breaking spaces, until dev adds their keys. */
const SETTLED = {
  countryCode: {
    en: (typed: string) => `No country matches “${typed}”.`,
    es: (typed: string) => `Ningún país coincide con «${typed}».`,
    fr: (typed: string) => `Aucun pays ne correspond à\u00a0«\u00a0${typed}\u00a0».`,
    pt: (typed: string) => `Nenhum país corresponde a «${typed}».`,
  },
  locale: {
    en: (typed: string) => `No language matches “${typed}”.`,
    es: (typed: string) => `Ningún idioma coincide con «${typed}».`,
    fr: (typed: string) => `Aucune langue ne correspond à\u00a0«\u00a0${typed}\u00a0».`,
    pt: (typed: string) => `Nenhum idioma corresponde a «${typed}».`,
  },
};

/** What a picker says when its search finds nothing (sc-200765): Account's words for a zone, an event's for a currency. Null for a blank search or one that finds some. */
export function pickerNoMatch(
  field: Picked,
  query: string,
  found: number,
  t: TFunction,
  locale: string,
): string | null {
  const typed = query.trim();
  if (typed === '' || found > 0) return null;

  if (field === 'timezone') return t('timeZone.noneMatch', { typed });
  if (field === 'currency') return t('eventEdit.noCurrency', { typed });
  const words = SETTLED[field];

  return (words[locale as keyof typeof words] ?? words.en)(typed);
}
