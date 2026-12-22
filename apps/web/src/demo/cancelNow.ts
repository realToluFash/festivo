import { formatLongDate } from '@soirely/domain';

import type { Period } from './comparePlans.ts';
import type { LegalLang } from './legal.ts';

/** The linguist's copy (sc-201662, #201926). */
export const NOW_WORDS: Readonly<
  Record<
    LegalLang,
    {
      cutoff: string;
      late: string;
      heading: string;
      dated: (date: string, zone: string) => string;
      datedLink: string;
      undated: string;
      undatedLink: string;
    }
  >
> = {
  en: {
    cutoff:
      'Your renewal will go ahead as scheduled. Once it finishes, you can ask to cancel at the end of the new billing period.',
    late: 'End-of-period cancellation was not scheduled. Your renewal will go ahead as scheduled. Once it finishes, you can ask to cancel at the end of the new billing period.',
    heading: 'Did you buy this plan for your own event?',
    dated: (date, zone) =>
      `Request cancellation by the end of ${date} (${zone}) to end your plan immediately and get a refund.`,
    datedLink: 'How to cancel now',
    undated: 'Contact Support to ask about cancelling now.',
    undatedLink: 'Refund policy',
  },
  es: {
    cutoff:
      'Su plan se renovará según lo previsto. Cuando termine la renovación, podrá solicitar la cancelación para el final del nuevo periodo de facturación.',
    late: 'No se ha programado la cancelación al final del periodo. Su plan se renovará según lo previsto. Cuando termine la renovación, podrá solicitar la cancelación para el final del nuevo periodo de facturación.',
    heading: '¿Contrató este plan para su propio evento?',
    dated: (date, zone) =>
      `Solicite la cancelación antes de que termine el día ${date} (${zone}) para cancelar el plan de inmediato y obtener un reembolso.`,
    datedLink: 'Cómo cancelar de inmediato',
    undated: 'Contacte con el equipo de soporte para consultar si puede cancelar de inmediato.',
    undatedLink: 'Política de reembolso',
  },
  fr: {
    cutoff:
      'Votre forfait sera renouvelé comme prévu. Une fois le renouvellement terminé, vous pourrez demander la résiliation à la fin de la nouvelle période de facturation.',
    late: 'La résiliation en fin de période n’a pas été programmée. Votre forfait sera renouvelé comme prévu. Une fois le renouvellement terminé, vous pourrez demander la résiliation à la fin de la nouvelle période de facturation.',
    heading: 'Avez-vous souscrit ce forfait pour votre propre évènement ?',
    dated: (date, zone) =>
      `Demandez la résiliation avant la fin de la journée du ${date} (${zone}) pour mettre fin à votre forfait immédiatement et obtenir un remboursement.`,
    datedLink: 'Comment résilier immédiatement',
    undated: 'Contactez l’assistance pour savoir si vous pouvez résilier immédiatement.',
    undatedLink: 'Politique de remboursement',
  },
  pt: {
    cutoff:
      'O seu plano será renovado como previsto. Quando a renovação terminar, pode pedir o cancelamento para o fim do novo período de faturação.',
    late: 'O cancelamento no fim do período não foi agendado. O seu plano será renovado como previsto. Quando a renovação terminar, pode pedir o cancelamento para o fim do novo período de faturação.',
    heading: 'Contratou este plano para o seu próprio evento?',
    dated: (date, zone) =>
      `Peça o cancelamento até ao fim do dia ${date} (${zone}) para cancelar o plano de imediato e receber um reembolso.`,
    datedLink: 'Como cancelar de imediato',
    undated: 'Contacte o apoio para saber se pode cancelar de imediato.',
    undatedLink: 'Política de reembolso',
  },
};

const WINDOW_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const LONDON = 'Europe/London';

const EEA: ReadonlySet<string> = new Set(
  'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'.split(
    ' ',
  ),
);

export interface LastDay {
  day: string;
  zone: string;
}

export interface Purchase {
  country: string | null;
  boughtAt: string;
  renewedAt: string | null;
  period: Period;
  /** The organisation's zone at the purchase or renewal, which a later change leaves as it was. */
  orgZone: string;
  /** Whether the cancellation information and any renewal notice went out on time. */
  informed: boolean;
  /** A later deadline that sc-134204 confirms. */
  confirmed: LastDay | null;
}

export type NowRoute = ({ kind: 'dated' } & LastDay) | { kind: 'undated' };

export function dayIn(moment: string, zone: string): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(moment));
  const part = (type: string) => parts.find((one) => one.type === type)?.value ?? '';

  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** What the page shows at a moment: the last day to cancel, the undated route where no deadline is reliable, or nothing once the window has passed. */
export function nowRoute(purchase: Purchase, at: string): NowRoute | null {
  const { country, boughtAt, renewedAt, period, orgZone, informed, confirmed } = purchase;
  const open = (last: LastDay): NowRoute | null =>
    dayIn(at, last.zone) > last.day ? null : { kind: 'dated', ...last };

  if (confirmed != null) return open(confirmed);
  if (country == null || EEA.has(country) || !informed) return { kind: 'undated' };

  const zone = country === 'GB' ? LONDON : orgZone;
  const from = renewedAt != null && country === 'GB' && period === 'year' ? renewedAt : boughtAt;

  return open({ day: addDays(dayIn(from, zone), WINDOW_DAYS), zone });
}

export function lastDayText(last: LastDay, locale: string): string {
  return formatLongDate(`${last.day}T00:00:00Z`, locale, 'UTC');
}

export function zoneText(last: LastDay, locale: string): string {
  return (
    new Intl.DateTimeFormat(locale, { timeZone: last.zone, timeZoneName: 'long' })
      .formatToParts(new Date(`${last.day}T12:00:00Z`))
      .find((part) => part.type === 'timeZoneName')?.value ?? last.zone
  );
}

export const WINDOWS = [
  'gb',
  'gb_last_minute',
  'expired',
  'org',
  'eu',
  'unknown',
  'renewal',
  'notice',
  'confirmed',
] as const;

export type WindowKey = (typeof WINDOWS)[number];

export function windowOf(raw: string | null): WindowKey {
  return WINDOWS.find((one) => one === raw) ?? 'gb';
}

/** 23:30 on 10 December in London, and already 11 December in Lagos. */
const BOUGHT_AT = '2026-12-10T23:30:00Z';
const YEAR_BEFORE = '2025-12-10T23:30:00Z';

export function purchaseOf(window: WindowKey, period: Period, renews: string): Purchase {
  const base: Purchase = {
    country: 'GB',
    boughtAt: BOUGHT_AT,
    renewedAt: null,
    period,
    orgZone: 'Africa/Lagos',
    informed: true,
    confirmed: null,
  };

  switch (window) {
    case 'org':
      return { ...base, country: 'NG' };
    case 'eu':
      return { ...base, country: 'FR', orgZone: 'Europe/Paris' };
    case 'unknown':
      return { ...base, country: null };
    case 'renewal':
      return { ...base, boughtAt: YEAR_BEFORE, renewedAt: BOUGHT_AT };
    case 'notice':
      return { ...base, boughtAt: YEAR_BEFORE, renewedAt: BOUGHT_AT, informed: false };
    case 'confirmed':
      return { ...base, confirmed: { day: addDays(renews, WINDOW_DAYS), zone: LONDON } };
    default:
      return base;
  }
}

export function readAt(window: WindowKey): string {
  if (window === 'gb_last_minute') return '2026-12-24T23:59:00Z';
  if (window === 'expired') return '2026-12-25T00:00:00Z';

  return '2026-12-18T10:00:00Z';
}

export function sampleLine(purchase: Purchase, at: string): string {
  const utc = (moment: string) => `${moment.slice(0, 10)} ${moment.slice(11, 16)} UTC`;
  const renewed = purchase.renewedAt == null ? '' : `, renewed ${utc(purchase.renewedAt)}`;

  return `Sample: bought ${utc(purchase.boughtAt)}${renewed}. Purchase country: ${purchase.country ?? 'not recorded'}. Organisation’s zone: ${purchase.orgZone}. ${purchase.informed ? 'Notices sent on time' : 'A notice is missing'}. Read ${utc(at)}.`;
}
