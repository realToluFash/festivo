import { cityWords, formatLongDate } from '@soirely/domain';
import i18next from 'i18next';

import { RESOURCES } from '../i18n/index.ts';
import { addDays } from '../routes/app/events/paymentShapes.ts';
import { dayIn } from '../routes/app/events/shareArea.ts';
import type { Period } from './comparePlans.ts';
import type { LegalLang } from './legal.ts';
import { cityOf } from './tellClient.ts';

const copyOf = (language: LegalLang) => {
  const { cancelNow, cancelRenewing, cancelLate } = RESOURCES[language].planAndBilling.compare;

  return { ...cancelNow, cutoff: cancelRenewing, late: cancelLate };
};

export const NOW_WORDS = {
  en: copyOf('en'),
  es: copyOf('es'),
  fr: copyOf('fr'),
  pt: copyOf('pt'),
};

const WINDOW_DAYS = 14;
const VISIBILITY_MARGIN_DAYS = 28;
const LONDON = 'Europe/London';

const EEA: ReadonlySet<string> = new Set(
  'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'.split(
    ' ',
  ),
);

const EEA_ZONES: Readonly<Partial<Record<string, string>>> = {
  FR: 'Europe/Paris',
};

export interface LastDay {
  day: string;
  zone: string;
}

export interface Purchase {
  country: string | null;
  boughtAt: string;
  switchedAt: string | null;
  renewedAt: string | null;
  period: Period;
  /** The organisation's zone at the purchase or renewal, which a later change leaves as it was. */
  orgZone: string;
  notice: 'timely' | 'unverified' | { receivedOn: string };
  /** A later last day Paddle or Soirely gave the buyer, in the governing zone's days. */
  given: string | 'unverified' | null;
  /** A later deadline that sc-134204 confirms outside the EU and EEA. */
  confirmed: LastDay | null;
}

export type NowRoute = ({ kind: 'dated' } & LastDay) | { kind: 'undated' };

export function yearAfter(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCFullYear(at.getUTCFullYear() + 1);

  const anniversary = at.toISOString().slice(0, 10);

  return day.endsWith('-02-29') ? addDays(anniversary, -1) : anniversary;
}

export function lastOfYearBeginning(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCFullYear(at.getUTCFullYear() + 1);

  return addDays(at.toISOString().slice(0, 10), -1);
}

const later = (one: string, other: string | null) => (other != null && other > one ? other : one);

export function eeaLastDay({
  country,
  boughtAt,
  switchedAt,
  notice,
  given,
}: Purchase): LastDay | null {
  const zone = country == null ? null : EEA_ZONES[country];
  if (zone == null || given === 'unverified') return null;

  const bought = dayIn(switchedAt ?? boughtAt, zone);
  const initial = addDays(bought, WINDOW_DAYS);
  const received =
    typeof notice === 'object' &&
    notice.receivedOn >= bought &&
    notice.receivedOn <= yearAfter(bought)
      ? notice.receivedOn
      : null;
  const baseDay =
    notice === 'timely'
      ? initial
      : received == null
        ? yearAfter(initial)
        : addDays(received, WINDOW_DAYS);
  const day = addDays(baseDay, VISIBILITY_MARGIN_DAYS);

  return { day: later(day, given), zone };
}

function lastDayElsewhere(purchase: Purchase): LastDay | null {
  const { country, boughtAt, switchedAt, period, orgZone, notice, given } = purchase;
  const uk = country === 'GB';
  const renewedAt =
    uk && period === 'year' && (purchase.renewedAt ?? '') > (switchedAt ?? '')
      ? purchase.renewedAt
      : null;
  const switchUnsettled = switchedAt != null && renewedAt == null;
  if (country == null || given === 'unverified' || switchUnsettled) return null;
  if (!uk && notice !== 'timely') return null;

  const zone = uk ? LONDON : orgZone;
  const fourteenth = addDays(dayIn(renewedAt ?? boughtAt, zone), WINDOW_DAYS);
  const day =
    notice === 'timely'
      ? fourteenth
      : notice === 'unverified'
        ? lastOfYearBeginning(fourteenth)
        : later(fourteenth, addDays(notice.receivedOn, WINDOW_DAYS - 1));

  return { day: later(day, given), zone };
}

export function nowRoute(purchase: Purchase, at: string): NowRoute | null {
  const { country, notice, confirmed } = purchase;
  const passed = (last: LastDay) => dayIn(at, last.zone) > last.day;
  const eea = country != null && EEA.has(country);
  const last = eea ? eeaLastDay(purchase) : (confirmed ?? lastDayElsewhere(purchase));
  if (last == null) return { kind: 'undated' };
  if (passed(last)) return null;

  return eea || (confirmed == null && notice !== 'timely')
    ? { kind: 'undated' }
    : { kind: 'dated', ...last };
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
  'gb_late',
  'gb_late_after',
  'gb_limit',
  'gb_limit_after',
  'gb_unresolved',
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
  'switch',
  'switch_canada',
  'switch_renewed',
  'confirmed',
] as const;

export type WindowKey = (typeof WINDOWS)[number];

export function windowOf(raw: string | null): WindowKey {
  return WINDOWS.find((one) => one === raw) ?? 'gb';
}

/** 23:30 on 10 December in London, and already 11 December in Lagos. */
const BOUGHT_AT = '2026-12-10T23:30:00Z';
const YEAR_BEFORE = '2025-12-10T23:30:00Z';
/** Its 14th day in London is 1 March 2027. */
const UK_LIMIT_AT = '2027-02-15T23:30:00Z';
const UK_LIMIT_RENEWED_AT = '2028-02-15T23:30:00Z';

export function purchaseOf(window: WindowKey, period: Period): Purchase {
  const base: Purchase = {
    country: 'GB',
    boughtAt: BOUGHT_AT,
    switchedAt: null,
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

  const franceSample = { ...france, boughtAt: '2027-02-28T23:30:00Z' };
  const ukLimit: Purchase = { ...base, boughtAt: UK_LIMIT_AT, notice: 'unverified' };
  const ukLimitAYearOn: Purchase =
    period === 'year' ? { ...ukLimit, renewedAt: UK_LIMIT_RENEWED_AT } : ukLimit;
  const switched: Purchase =
    period === 'year' ? { ...base, switchedAt: '2026-12-20T23:30:00Z' } : base;

  switch (window) {
    case 'gb_late':
    case 'gb_late_after':
      return { ...ukLimit, notice: { receivedOn: '2027-05-10' } };
    case 'gb_limit':
    case 'gb_limit_after':
      return ukLimitAYearOn;
    case 'gb_unresolved':
      return { ...ukLimitAYearOn, given: 'unverified' };
    case 'org':
      return { ...base, country: 'NG' };
    case 'eu':
      return france;
    case 'eu_holiday':
    case 'eu_holiday_after':
      return { ...franceSample, notice: 'timely' };
    case 'eu_late':
    case 'eu_late_after':
      return {
        ...franceSample,
        notice: { receivedOn: '2027-05-10' },
      };
    case 'eu_limit':
    case 'eu_limit_after':
      return franceSample;
    case 'eu_unresolved':
      return { ...franceSample, given: 'unverified' };
    case 'unknown':
      return { ...base, country: null };
    case 'renewal':
      return { ...base, boughtAt: YEAR_BEFORE, renewedAt: BOUGHT_AT };
    case 'notice':
      return period === 'year'
        ? { ...base, boughtAt: YEAR_BEFORE, renewedAt: BOUGHT_AT, notice: 'unverified' }
        : { ...base, notice: 'unverified' };
    case 'switch':
      return switched;
    case 'switch_canada':
      return { ...switched, country: 'CA', orgZone: 'America/Toronto' };
    case 'switch_renewed':
      return period === 'year'
        ? {
            ...base,
            boughtAt: '2025-11-10T23:30:00Z',
            switchedAt: YEAR_BEFORE,
            renewedAt: BOUGHT_AT,
          }
        : base;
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
  gb_late: '2027-05-23T22:59:00Z',
  gb_late_after: '2027-05-23T23:00:00Z',
  gb_limit: '2028-02-29T23:59:00Z',
  gb_limit_after: '2028-03-01T00:00:00Z',
  gb_unresolved: '2028-03-01T00:00:00Z',
  switch: '2027-01-05T10:00:00Z',
  switch_canada: '2027-01-05T10:00:00Z',
  eu_holiday: '2027-04-12T21:59:00Z',
  eu_holiday_after: '2027-04-12T22:00:00Z',
  eu_late: '2027-06-21T21:59:00Z',
  eu_late_after: '2027-06-21T22:00:00Z',
  eu_limit: '2028-04-12T21:59:00Z',
  eu_limit_after: '2028-04-12T22:00:00Z',
  eu_unresolved: '2028-04-12T22:00:00Z',
};

export function readAt(window: WindowKey): string {
  return READ_AT[window] ?? '2026-12-18T10:00:00Z';
}

function noticeLine({ notice }: Purchase): string {
  if (notice === 'timely') return 'Notices shown to be on time';
  if (notice === 'unverified') return 'A notice is missing or unverified';

  return `Notice received late, on ${notice.receivedOn}`;
}

function whyNoLastDay({ given, switchedAt }: Purchase): string {
  if (given === 'unverified') return 'a possible later date is unverified';
  if (switchedAt != null) return 'sc-134204 has not settled whether the switch opens a window';

  return 'the notice is unverified';
}

function lastDayLine(purchase: Purchase): string {
  const { country, notice, confirmed } = purchase;
  if (country == null || confirmed != null) return '';
  const eea = EEA.has(country);
  const last = eea ? eeaLastDay(purchase) : lastDayElsewhere(purchase);
  if (last == null) return ` Last day: not established, ${whyNoLastDay(purchase)}.`;

  return eea || notice !== 'timely'
    ? ` Last day, never shown to the buyer: ${last.day}, ${last.zone}.`
    : '';
}

export function sampleLine(purchase: Purchase, at: string): string {
  const utc = (moment: string) => `${moment.slice(0, 10)} ${moment.slice(11, 16)} UTC`;
  const switched =
    purchase.switchedAt == null ? '' : `, switched to yearly ${utc(purchase.switchedAt)}`;
  const renewed = purchase.renewedAt == null ? '' : `, renewed ${utc(purchase.renewedAt)}`;

  return `Sample: bought ${utc(purchase.boughtAt)}${switched}${renewed}. Purchase country: ${purchase.country ?? 'not recorded'}. Organisation’s zone: ${purchase.orgZone}. ${noticeLine(purchase)}.${lastDayLine(purchase)} Read ${utc(at)}.`;
}
