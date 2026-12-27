import { narrowLocale, smsDestinationLine } from '@soirely/domain';
import i18next, { t } from 'i18next';
export const CTW = {
  andMore: (count: number) => t('eventMessages.inviteAndMore', { count }),
  closed: (count: number) => t('eventMessages.smsClosedCountries', { count }),
  noneReached: (count: number) => t('eventMessages.inviteEmailOnly', { count }),
  early:
    'Tue, Nov 3 at 08:20 London time, so a text to the United Kingdom waits. In the sample, texts to the United States and Nigeria are unavailable.',
  shuts: (country: string) =>
    `In the sample, texts to ${country} become unavailable while this is open, so the server finds it when you press Send.`,
  demoClosed: 'Demo only: what is closed',
} as const;

export function smsDestinationWords(country: string | undefined, code: string | null): string {
  const locale = narrowLocale(i18next.resolvedLanguage ?? i18next.language);
  const { key, ...values } = smsDestinationLine(country, code, locale);

  return t(`eventMessages.${key}`, values);
}
