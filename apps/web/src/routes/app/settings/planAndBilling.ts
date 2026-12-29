import type {
  BillingCredits,
  BillingPaid,
  BillingUsage,
  CreditRise,
  UsageLine,
} from '@soirely/api-client';
import { minorDigits, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

export type CardKey = 'plan' | 'usage' | 'credits' | 'method';

export type Rule = 'full' | 'credits' | 'waits' | 'warns';

export interface Row {
  key: string;
  name: string;
  lines: string[];
  rule: Rule | null;
  meter: { used: number; of: number } | null;
  over: 'full' | 'allUsed' | null;
  /** Under SMS and WhatsApp, what the credits paid for: the lines above 0, in the API's order (sc-134121). */
  parts?: Part[];
}

export interface Part {
  key: UsageLine;
  name: string;
  count: string;
}

const LINE_WORDS: Readonly<Record<UsageLine, string>> = {
  guests: 'guests',
  reminders: 'reminders',
  cues: 'cues',
  staff_link: 'staffLink',
  briefing: 'briefing',
  other: 'other',
};

/** The lines with a count, so a row at 0 has none. */
export function partsOf(paid: BillingPaid, t: TFunction, locale: string): Part[] {
  const format = numberFormat(locale);

  return paid.lines
    .filter((one) => one.sent > 0)
    .map((one) => ({
      key: one.line,
      name: t(`planAndBilling.usageLines.${LINE_WORDS[one.line]}`),
      count: format.format(one.sent),
    }));
}

const DAY = 86_400_000;

const UNITS = [
  { unit: 'terabyte', size: 1e12 },
  { unit: 'gigabyte', size: 1e9 },
  { unit: 'megabyte', size: 1e6 },
] as const;

/** Decimal, in the largest of MB, GB and TB it is at least 1 of (MB below 1 MB), one decimal at most, rounded down: 1.99 GB reads 1.9 GB. */
export function size(bytes: number, locale: string): string {
  const { unit, size: per } = UNITS.find((one) => bytes >= one.size) ?? UNITS[2];
  const value = Math.floor(bytes / (per / 10)) / 10;

  return numberFormat(locale, { style: 'unit', unit, maximumFractionDigits: 1 }).format(value);
}

/** The period's first and last day in the organisation's zone, as the locale writes a range: the end is the next period's start, so its last day is the day before. */
export function periodRange(usage: BillingUsage, locale: string): string {
  const format = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    timeZone: usage.timeZone,
  });

  return format.formatRange(
    new Date(usage.periodStart),
    new Date(Date.parse(usage.periodEnd) - DAY),
  );
}

/** The amount in the currency's minor unit, written for the reader. */
export function money(minor: number, currency: string, locale: string): string {
  const format = numberFormat(locale, { style: 'currency', currency });
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  const amount = minor / 10 ** digits;

  return numberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: Number.isInteger(amount) ? 0 : digits,
  }).format(amount);
}

/** The amount to the currency's minor unit, as Intl writes it by default: £55.00, never £55. */
export function exactMoney(minor: number, currency: string, locale: string): string {
  return numberFormat(locale, { style: 'currency', currency }).format(
    minor / 10 ** minorDigits(currency),
  );
}

export function shortDate(iso: string, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(iso));
}

function overOf(rule: Rule, used: number, of: number): Row['over'] {
  if (used < of) return null;

  return rule === 'full' ? 'full' : 'allUsed';
}

/** Usage this period's rows, one flat list in the catalogue's order, each with its own rule; a meter only where the plan sets an allowance (sc-3934). */
export function rowsOf(usage: BillingUsage, t: TFunction, locale: string): Row[] {
  const counted = (
    key: string,
    name: string,
    used: number,
    allowed: number | null,
    of: string,
    unlimited: string,
  ): Row =>
    allowed == null
      ? {
          key,
          name,
          lines: [t(unlimited, { count: used })],
          rule: 'full',
          meter: null,
          over: null,
        }
      : {
          key,
          name,
          lines: [t(of, { used, count: allowed })],
          rule: 'full',
          meter: { used, of: allowed },
          over: overOf('full', used, allowed),
        };
  const paid = (key: 'sms' | 'whatsapp'): Row => ({
    key,
    name: t(`planAndBilling.rows.${key}`),
    lines: [t('planAndBilling.noneIncluded', { sent: usage[key].sent })],
    rule: 'waits',
    meter: null,
    over: null,
    parts: partsOf(usage[key], t, locale),
  });
  const drafts = usage.assistantDrafts;
  const stored = usage.storageBytes;

  return [
    counted(
      'liveEvents',
      t('planAndBilling.rows.liveEvents'),
      usage.liveEvents.used,
      usage.liveEvents.allowed,
      'planAndBilling.liveEventsOf',
      'planAndBilling.liveEventsUnlimited',
    ),
    counted(
      'seats',
      t('planAndBilling.rows.seats'),
      usage.teamSeats.used,
      usage.teamSeats.allowed,
      'planAndBilling.seatsOf',
      'planAndBilling.seatsUnlimited',
    ),
    peopleRow(usage, t),
    {
      key: 'email',
      name: t('planAndBilling.rows.email'),
      lines: [t('planAndBilling.emailIncluded', { sent: usage.email.used })],
      rule: null,
      meter: null,
      over: null,
    },
    paid('sms'),
    paid('whatsapp'),
    {
      key: 'drafts',
      name: t('planAndBilling.rows.drafts'),
      lines: [
        drafts.included == null
          ? t('planAndBilling.draftsUnlimited', { count: drafts.used })
          : t('planAndBilling.draftsOf', { used: drafts.used, count: drafts.included }),
      ],
      rule: 'credits',
      meter: drafts.included == null ? null : { used: drafts.used, of: drafts.included },
      over: drafts.included == null ? null : overOf('credits', drafts.used, drafts.included),
    },
    {
      key: 'storage',
      name: t('planAndBilling.rows.storage'),
      lines: [
        t('planAndBilling.storageOf', {
          used: size(stored.used, locale),
          included: size(stored.included ?? 0, locale),
        }),
      ],
      rule: 'warns',
      meter: stored.included == null ? null : { used: stored.used, of: stored.included },
      over: stored.included == null ? null : overOf('warns', stored.used, stored.included),
    },
  ];
}

function peopleRow(usage: BillingUsage, t: TFunction): Row {
  const { largest, allowed, plan } = usage.peoplePerEvent;
  const base = { key: 'people', name: t('planAndBilling.rows.people'), rule: 'full' as const };
  if (largest == null)
    return {
      ...base,
      lines: [t('planAndBilling.upTo', { count: allowed })],
      meter: null,
      over: null,
    };
  const over = overOf('full', largest.people, allowed);
  if (plan)
    return {
      ...base,
      lines: [
        t('planAndBilling.largestOf', {
          used: largest.people,
          count: allowed,
          event: largest.name,
        }),
      ],
      meter: { used: largest.people, of: allowed },
      over,
    };

  return {
    ...base,
    lines: [
      t('planAndBilling.largestUpTo', {
        people: t('planAndBilling.people', { count: largest.people }),
        upTo: t('planAndBilling.upTo', { count: allowed }),
      }),
    ],
    meter: null,
    over,
  };
}

/** A rising unit named as the Usage rows name its channel, then any country as a label, then what one unit is. */
export function riseUnit(rise: CreditRise, t: TFunction, locale: string): string {
  const country =
    rise.country == null
      ? ''
      : (new Intl.DisplayNames([locale], { type: 'region' }).of(rise.country) ?? rise.country);
  const unit =
    rise.unit === 'sms'
      ? t('planAndBilling.units.sms', { country })
      : rise.unit === 'whatsapp'
        ? t(
            rise.category === 'marketing'
              ? 'planAndBilling.units.whatsappMarketing'
              : 'planAndBilling.units.whatsapp',
            { country },
          )
        : rise.unit === 'email'
          ? t('planAndBilling.units.email')
          : rise.unit === 'assistant_draft'
            ? t('planAndBilling.units.assistantDraft')
            : rise.unit === 'assistant_floor_plan'
              ? t('planAndBilling.units.assistantFloorPlan')
              : t('planAndBilling.units.assistantQuestion');

  return t('planAndBilling.riseUnit', { unit, from: rise.from, count: rise.to });
}

export function riseLines(
  credits: BillingCredits,
  t: TFunction,
  locale: string,
): { head: string; units: string[] } | null {
  if (credits.rise == null) return null;

  return {
    head: t('planAndBilling.riseHead', { date: shortDate(credits.rise.effectiveFrom, locale) }),
    units: credits.rise.units.map((rise) => riseUnit(rise, t, locale)),
  };
}

/** How full a meter's track is, in twentieths, never past its end; anything used shows. */
export function fillStep(used: number, of: number): number {
  if (of <= 0) return used > 0 ? 20 : 0;

  return Math.min(20, Math.max(used > 0 ? 1 : 0, Math.floor((used / of) * 20)));
}
