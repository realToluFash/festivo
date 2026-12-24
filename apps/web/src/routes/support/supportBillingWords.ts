import {
  isPlan,
  type MeterKind,
  type SupportMeterRow,
  type SupportSubscriptionChange,
} from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { size } from '../app/settings/planAndBilling.ts';

/** A day in the organisation's zone, as "14 Nov 2026"; a bare date is a calendar day and is never moved by the zone. */
export function supportDay(iso: string, locale: string, timeZone: string): string {
  const bare = iso.length === 10;

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: bare ? 'UTC' : timeZone,
  }).format(new Date(bare ? `${iso}T00:00:00Z` : iso));
}

export function atLine(iso: string, locale: string, t: TFunction): string {
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(new Date(iso));

  return t('support.billing.credits.atLine', { day: supportDay(iso, locale, 'UTC'), time });
}

function amount(kind: MeterKind, n: number, locale: string): string {
  return kind === 'storage_bytes' ? size(n, locale) : numberFormat(locale).format(n);
}

/** "18.4 GB of 100 GB" under a plan limit; the figure alone for SMS and WhatsApp, which have none. */
export function meterCell(
  kind: MeterKind,
  used: number | null,
  limit: number | null,
  locale: string,
  t: TFunction,
): string {
  if (used == null) return t('support.billing.usage.notMeasured');
  if (limit == null) return amount(kind, used, locale);

  return t('support.billing.usage.of', {
    used: amount(kind, used, locale),
    allowance: amount(kind, limit, locale),
  });
}

export function lastCell(row: SupportMeterRow, locale: string, t: TFunction): string {
  return meterCell(row.kind, row.last, row.lastLimit, locale, t);
}

/** One side of a history line, worded as the facts above it are. */
export function changeValue(
  change: SupportSubscriptionChange,
  value: string | null,
  locale: string,
  timeZone: string,
  t: TFunction,
): string {
  if (value == null) return t('support.billing.changeNone');
  switch (change.kind) {
    case 'plan':
    case 'scheduled_plan':
      return isPlan(value) ? t(`plan.name.${value}`) : value;
    case 'status':
      return ['active', 'past_due', 'read_only', 'cancelled'].includes(value)
        ? t(`support.billing.status.${value}`)
        : value;
    case 'billing_interval':
      return value === 'month' || value === 'year' ? t(`support.billing.interval.${value}`) : value;
    case 'period_end':
    case 'period_start':
      return supportDay(value, locale, timeZone);
    default:
      return value;
  }
}
