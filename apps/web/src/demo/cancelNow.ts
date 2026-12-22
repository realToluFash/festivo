import { cityWords, formatLongDate } from '@soirely/domain';
import i18next from 'i18next';

import type { Period } from './comparePlans.ts';
import type { LegalLang } from './legal.ts';
import { cityOf } from './tellClient.ts';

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

/** Official public holidays by country and year, a regional one counted for the whole country. A year not listed leaves the end of a window unknown. */
const CALENDARS: Readonly<
  Record<string, { zone: string; holidays: Readonly<Record<string, string>> }>
> = {
  FR: {
    zone: 'Europe/Paris',
    holidays: {
      2025: '01-01 04-18 04-21 05-01 05-08 05-29 06-09 07-14 08-15 11-01 11-11 12-25 12-26',
      2026: '01-01 04-03 04-06 05-01 05-08 05-14 05-25 07-14 08-15 11-01 11-11 12-25 12-26',
      2027: '01-01 03-26 03-29 05-01 05-06 05-08 05-17 07-14 08-15 11-01 11-11 12-25 12-26',
    },
  },
};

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
  /** The cancellation information and any renewal notice: on time, late with the day it reached the buyer, or missing or unproven. */
  notice: 'timely' | 'unverified' | { receivedOn: string };
  /** A later last day Paddle or Soirely gave an EU or EEA buyer, in the buyer's local days. */
  given: string | 'unverified' | null;
  /** A later deadline that sc-134204 confirms outside the EU and EEA. */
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

function yearAfter(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCFullYear(at.getUTCFullYear() + 1);

  return at.toISOString().slice(0, 10);
}

/** The day itself, or the next working day where it falls on a weekend or public holiday; none where that year's holidays are not listed. */
function workingDay(country: string, day: string): string | null {
  const holidays = CALENDARS[country]?.holidays[day.slice(0, 4)];
  if (holidays == null) return null;
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const closed = weekday === 0 || weekday === 6 || holidays.split(' ').includes(day.slice(5));

  return closed ? workingDay(country, addDays(day, 1)) : day;
}

/** The last day of an EU or EEA window (Legal, sc-134204 #202098), or none while it cannot be established. The page never shows it. */
export function eeaLastDay({ country, boughtAt, notice, given }: Purchase): LastDay | null {
  const zone = country == null ? null : CALENDARS[country]?.zone;
  if (country == null || zone == null || given === 'unverified') return null;

  const bought = dayIn(boughtAt, zone);
  const initial = workingDay(country, addDays(bought, WINDOW_DAYS));
  if (initial == null) return null;
  const received =
    typeof notice === 'object' && notice.receivedOn <= yearAfter(bought) ? notice.receivedOn : null;
  const day =
    notice === 'timely'
      ? initial
      : workingDay(country, received == null ? yearAfter(initial) : addDays(received, WINDOW_DAYS));
  if (day == null) return null;

  return { day: given != null && given > day ? given : day, zone };
}

/** What the page shows at a moment: the last day to cancel, the undated route where no deadline is reliable, or nothing once the window has passed. */
export function nowRoute(purchase: Purchase, at: string): NowRoute | null {
  const { country, boughtAt, renewedAt, period, orgZone, notice, confirmed } = purchase;
  const passed = (last: LastDay) => dayIn(at, last.zone) > last.day;
  const open = (last: LastDay): NowRoute | null =>
    passed(last) ? null : { kind: 'dated', ...last };

  if (country != null && EEA.has(country)) {
    const last = eeaLastDay(purchase);

    return last != null && passed(last) ? null : { kind: 'undated' };
  }
  if (confirmed != null) return open(confirmed);
  if (country == null || notice !== 'timely') return { kind: 'undated' };

  const zone = country === 'GB' ? LONDON : orgZone;
  const from = renewedAt != null && country === 'GB' && period === 'year' ? renewedAt : boughtAt;

  return open({ day: addDays(dayIn(from, zone), WINDOW_DAYS), zone });
}

export function lastDayText(last: LastDay, locale: string): string {
  return formatLongDate(`${last.day}T00:00:00Z`, locale, 'UTC');
}

/** "London time" all year: the zone's city in the words' own language, never the device's region (l10n, #202094). */
export function zoneText(zone: string, copy: LegalLang): string {
  return i18next.getFixedT(copy)(
    'eventMessages.cityTime',
    cityWords(cityOf(zone, copy), copy, zone),
  );
}

export const WINDOWS = [
  'gb',
  'gb_last_minute',
  'expired',
  'org',
  'eu',
  'eu_holiday',
  'eu_holiday_after',
  'eu_late',
  'eu_late_after',
  'eu_limit',
  'eu_limit_after',
  'eu_unresolved',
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

export function purchaseOf(window: WindowKey, period: Period): Purchase {
  const base: Purchase = {
    country: 'GB',
    boughtAt: BOUGHT_AT,
    renewedAt: null,
    period,
    orgZone: 'Africa/Lagos',
    notice: 'timely',
    given: null,
    confirmed: null,
  };
  const france: Purchase = {
    ...base,
    country: 'FR',
    orgZone: 'Europe/Paris',
    notice: 'unverified',
  };

  switch (window) {
    case 'org':
      return { ...base, country: 'NG' };
    case 'eu':
      return france;
    case 'eu_holiday':
    case 'eu_holiday_after':
      return { ...france, boughtAt: '2027-03-12T23:30:00Z', notice: 'timely' };
    case 'eu_late':
    case 'eu_late_after':
      return {
        ...france,
        boughtAt: '2027-02-28T23:30:00Z',
        notice: { receivedOn: '2027-05-10' },
      };
    case 'eu_limit':
    case 'eu_limit_after':
      return { ...france, boughtAt: '2025-12-17T23:30:00Z' };
    case 'eu_unresolved':
      return { ...france, boughtAt: '2025-12-17T23:30:00Z', given: 'unverified' };
    case 'unknown':
      return { ...base, country: null };
    case 'renewal':
      return { ...base, boughtAt: YEAR_BEFORE, renewedAt: BOUGHT_AT };
    case 'notice':
      return { ...base, boughtAt: YEAR_BEFORE, renewedAt: BOUGHT_AT, notice: 'unverified' };
    case 'confirmed':
      return {
        ...base,
        confirmed: { day: period === 'year' ? '2027-12-24' : '2027-01-24', zone: LONDON },
      };
    default:
      return base;
  }
}

const READ_AT: Partial<Record<WindowKey, string>> = {
  gb_last_minute: '2026-12-24T23:59:00Z',
  expired: '2026-12-25T00:00:00Z',
  eu_holiday: '2027-03-30T21:59:00Z',
  eu_holiday_after: '2027-03-30T22:00:00Z',
  eu_late: '2027-05-24T21:59:00Z',
  eu_late_after: '2027-05-24T22:00:00Z',
  eu_limit: '2027-01-04T22:59:00Z',
  eu_limit_after: '2027-01-04T23:00:00Z',
  eu_unresolved: '2027-01-04T23:00:00Z',
};

export function readAt(window: WindowKey): string {
  return READ_AT[window] ?? '2026-12-18T10:00:00Z';
}

function noticeLine({ notice }: Purchase): string {
  if (notice === 'timely') return 'Notices shown to be on time';
  if (notice === 'unverified') return 'A notice is missing or unverified';

  return `Notice received late, on ${notice.receivedOn}`;
}

function eeaLine(purchase: Purchase): string {
  if (purchase.country == null || !EEA.has(purchase.country)) return '';
  const last = eeaLastDay(purchase);

  return last == null
    ? ' Last day: not established, a possible later date is unverified.'
    : ` Last day, never shown to the buyer: ${last.day}, ${last.zone}.`;
}

export function sampleLine(purchase: Purchase, at: string): string {
  const utc = (moment: string) => `${moment.slice(0, 10)} ${moment.slice(11, 16)} UTC`;
  const renewed = purchase.renewedAt == null ? '' : `, renewed ${utc(purchase.renewedAt)}`;

  return `Sample: bought ${utc(purchase.boughtAt)}${renewed}. Purchase country: ${purchase.country ?? 'not recorded'}. Organisation’s zone: ${purchase.orgZone}. ${noticeLine(purchase)}.${eeaLine(purchase)} Read ${utc(at)}.`;
}
