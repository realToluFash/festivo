import { narrowLocale, smsDestinationLine } from '@soirely/domain';
import i18next, { t } from 'i18next';

import { demoWords } from './demoWords.ts';

/** The words for guests whose country Soirely cannot text (sc-201616), pm's of #201903. */
export const CTW = {
  early:
    'Tue, Nov 3 at 08:20 London time, so a text to the United Kingdom waits. In the sample, texts to the United States and Nigeria are unavailable.',
  shuts:
    'In the sample, texts to {{country}} become unavailable while this is open, so the server finds it when you press Send.',
} as const;

export const ctw = {
  ...demoWords(CTW),
  closed: (count: number) => t('eventMessages.smsClosedCountries', { count }),
  noneReached: (count: number) => t('eventMessages.inviteEmailOnly', { count }),
  andMore: (count: number) => t('eventMessages.inviteAndMore', { count }),
};

export function smsDestinationWords(country: string | undefined, code: string | null): string {
  const locale = narrowLocale(i18next.resolvedLanguage ?? i18next.language);
  const { key, ...values } = smsDestinationLine(country, code, locale);

  return t(`eventMessages.${key}`, values);
}
