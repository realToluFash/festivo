import type { MessageRateKey } from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';

/** The three rates Message rates shows for a country (sc-149077), named as sc-3934's rise note names them. */
export const RATE_ROWS: readonly { key: MessageRateKey; unit: string }[] = [
  { key: 'sms', unit: 'planAndBilling.units.sms' },
  { key: 'utility', unit: 'planAndBilling.units.whatsapp' },
  { key: 'marketing', unit: 'planAndBilling.units.whatsappMarketing' },
];

/** The rule's example, a price in micro-dollars: USD 0.0842. */
export const EXAMPLE_MICRO_DOLLARS = 84_200;

export function creditsFor(microDollars: number, microDollarsPerCredit: number): number {
  return Math.max(0, Math.ceil(microDollars / microDollarsPerCredit));
}

/** The rule's divisor and example price, written for the reader's locale and never into the string. */
export function ruleFigures(microDollarsPerCredit: number, locale: string) {
  return {
    divisor: numberFormat(locale, { minimumFractionDigits: 4 }).format(
      microDollarsPerCredit / 1_000_000,
    ),
    price: numberFormat(locale, {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'code',
      minimumFractionDigits: 4,
    }).format(EXAMPLE_MICRO_DOLLARS / 1_000_000),
    credits: creditsFor(EXAMPLE_MICRO_DOLLARS, microDollarsPerCredit),
  };
}

/** The day a change applies, as the reader's locale writes a long date, in the organisation's time zone. */
export function longDay(iso: string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }).format(new Date(iso));
}

/** The addresses the Terms' clause 6.4(c) names (sc-28982). */
export const PROVIDER_PAGES = {
  twilio: 'https://www.twilio.com/en-us/sms/pricing/us',
  meta: 'https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing',
} as const;
