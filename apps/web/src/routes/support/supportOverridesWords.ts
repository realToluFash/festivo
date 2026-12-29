import type {
  OverrideLimit,
  OverrideTarget,
  SupportOverride,
  SupportOverrides,
} from '@soirely/api-client';
import { moneyLanguage, numberFormat, readWhole } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { size } from '../app/settings/planAndBilling.ts';
import { supportDay } from './supportBillingWords.ts';

/** Plan and billing's Compare plans already names every limit; overrides use the same words. */
const LIMIT_NAMES: Record<OverrideLimit, string> = {
  live_events: 'liveEvents',
  guests_per_event: 'peoplePerEvent',
  team_seats: 'teamSeats',
  email: 'email',
  ai_requests: 'assistantDrafts',
  storage_bytes: 'storageBytes',
};

/** Storage is entered and read in whole gigabytes; the API keeps bytes. */
const GIGABYTE = 1_000_000_000;

export function targetId(target: OverrideTarget): string {
  return `${target.kind}:${target.key}`;
}

export function targetName(target: OverrideTarget, t: TFunction): string {
  return target.kind === 'limit'
    ? t(`planAndBilling.compare.limits.${LIMIT_NAMES[target.key]}`)
    : t(`planAndBilling.compare.features.${target.key}`);
}

export function valueWords(
  target: OverrideTarget,
  value: number | 'unlimited' | boolean,
  locale: string,
  t: TFunction,
): string {
  if (value === 'unlimited') return t('planAndBilling.compare.unlimited');
  if (typeof value === 'boolean') return t(`support.billing.overrides.${value ? 'on' : 'off'}`);
  if (target.kind === 'limit' && target.key === 'storage_bytes') return size(value, locale);

  return numberFormat(locale).format(value);
}

export interface Offer {
  target: OverrideTarget;
  planValue: number | false;
}

export function offersOf(overrides: SupportOverrides): { limits: Offer[]; features: Offer[] } {
  return {
    limits: overrides.offered.limits.map((one) => ({
      target: { kind: 'limit', key: one.key },
      planValue: one.planValue,
    })),
    features: overrides.offered.features.map((key) => ({
      target: { kind: 'feature', key },
      planValue: false,
    })),
  };
}

export interface OverrideForm {
  target: string;
  amount: string;
  ends: string;
  reason: string;
}

export type OverrideField = 'target' | 'value' | 'ends' | 'reason';
export type OverrideErrors = Partial<Record<OverrideField, string>>;

export const BLANK_OVERRIDE: OverrideForm = { target: '', amount: '', ends: '', reason: '' };

export function day(iso: string, locale: string): string {
  return supportDay(iso, locale, 'UTC');
}

/** What Add override refuses before it sends, each under its own field; the API refuses the same. */
export function checkOverride(
  form: OverrideForm,
  overrides: SupportOverrides,
  locale: string,
  t: TFunction,
): OverrideErrors {
  const errors: OverrideErrors = {};
  const { limits, features } = offersOf(overrides);
  const offer = [...limits, ...features].find((one) => targetId(one.target) === form.target);
  const refused = (key: string, values: Record<string, unknown> = {}) =>
    t(`support.billing.overrides.refused.${key}`, values);

  if (offer == null) errors.target = refused('target');
  else if (overrides.active.some((one) => targetId(one.target) === form.target))
    errors.target = refused('taken');

  const amount = form.amount.trim();
  if (offer?.target.kind !== 'feature') {
    if (amount === '') errors.value = refused('amount');
    else if (readWhole(amount, moneyLanguage(locale)) == null) errors.value = refused('whole');
    else if (offer != null && typeof offer.planValue === 'number') {
      if (amountOf(offer.target, amount, locale) <= offer.planValue)
        errors.value = refused('more', {
          plan: valueWords(offer.target, offer.planValue, locale, t),
        });
    }
  }

  const window = overrides.window;
  if (form.ends === '') errors.ends = refused('ends');
  else if (window != null && form.ends < window.first)
    errors.ends = refused('early', { first: day(window.first, locale) });
  else if (window != null && form.ends > window.last)
    errors.ends = refused('late', { last: day(window.last, locale), days: window.days });

  if (form.reason.trim() === '') errors.reason = refused('reason');

  return errors;
}

/** The number the API keeps for what was typed: gigabytes become bytes. */
export function amountOf(target: OverrideTarget, amount: string, locale: string): number {
  const typed = readWhole(amount, moneyLanguage(locale)) ?? 0;

  return target.kind === 'limit' && target.key === 'storage_bytes' ? typed * GIGABYTE : typed;
}

export function atLine(iso: string, locale: string, t: TFunction): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(new Date(iso));

  return t('support.billing.overrides.dayAt', { day: day(iso, locale), time });
}

export function endsLine(override: SupportOverride, locale: string, t: TFunction): string {
  return t('support.billing.overrides.dayEnd', { day: day(override.endsOn, locale) });
}

/** The API's 422 names `what`, `value`, `endsOn` and `reason`; the form's fields are named as the design's. */
export function serverErrors(fields: Record<string, string>): OverrideErrors {
  const errors: OverrideErrors = {};
  if (fields.what != null) errors.target = fields.what;
  if (fields.value != null) errors.value = fields.value;
  if (fields.endsOn != null) errors.ends = fields.endsOn;
  if (fields.reason != null) errors.reason = fields.reason;

  return errors;
}
