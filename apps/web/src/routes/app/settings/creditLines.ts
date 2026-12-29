import type { CreditChannel, CreditLine } from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

export const CARD_LINES = 10;

const CHANNEL_WORDS = {
  whatsapp: 'whatsapp',
  sms: 'sms',
  ai_request: 'assistant',
  floor_plan: 'floorPlan',
} as const satisfies Record<CreditChannel, string>;

/** What a line is, in the reader's language; a refund adds when support credits back use and takes away when a pack's payment is refunded; a move adds on the account the credits arrive at and takes away on the one they leave. */
export function lineWords(line: CreditLine, t: TFunction): string {
  switch (line.kind) {
    case 'used':
      return t(`planAndBilling.entries.${CHANNEL_WORDS[line.channel]}`, { count: line.units });
    case 'refunded':
      return t(`planAndBilling.entries.${line.credits > 0 ? 'returned' : 'packRefunded'}`);
    case 'reversed':
      return t('planAndBilling.entries.packReversed');
    case 'restored':
      return t('planAndBilling.entries.packRestored');
    case 'moved':
      return t(`planAndBilling.entries.${line.credits > 0 ? 'movedIn' : 'movedOut'}`);
    default:
      return t(`planAndBilling.entries.${line.kind}`);
  }
}

/** The day it was written, in the organisation's time zone, so an entry at 23:30 UTC in Lagos is the next day. */
export function lineDate(at: string, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(at));
}

/** The amount with its plus or minus as text, grouped by the reader's locale. */
export function signedCredits(credits: number, locale: string): string {
  return `${credits < 0 ? '−' : '+'}${numberFormat(locale).format(Math.abs(credits))}`;
}
