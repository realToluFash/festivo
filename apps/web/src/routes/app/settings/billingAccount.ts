import type { AccountOrganisation, BillingAccount } from '@soirely/api-client';
import { minorDigits, numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** This organisation first, then the others by name in the reader's collation. */
export function ordered(
  rows: readonly AccountOrganisation[],
  locale: string,
): AccountOrganisation[] {
  const order = new Intl.Collator(locale);

  return [...rows].sort((a, b) => (a.here ? -1 : b.here ? 1 : order.compare(a.name, b.name)));
}

export function byName<T extends { name: string }>(orgs: readonly T[], locale: string): T[] {
  const order = new Intl.Collator(locale);

  return [...orgs].sort((a, b) => order.compare(a.name, b.name));
}

/** The organisations the account pays for now: a joining one is not on it yet; a leaving one is until its renewal. */
export function paidFor(rows: readonly AccountOrganisation[]): number {
  return rows.filter((row) => row.line?.kind !== 'joins' && row.line?.kind !== 'joinsOpen').length;
}

/** A row's date in the reader's locale, with the year only when it isn't this year. */
export function accountDate(
  iso: string,
  locale: string,
  timeZone: string,
  now = new Date(),
): string {
  const yearOf = (date: Date) =>
    new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(date);
  const when = new Date(iso);

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(yearOf(when) === yearOf(now) ? {} : { year: 'numeric' }),
    timeZone,
  }).format(when);
}

/** An ISO code with the amount, since a symbol alone cannot tell one dollar from another. */
export function isoMoney(minor: number, currency: string, locale: string): string {
  const digits = minorDigits(currency);
  const amount = minor / 10 ** digits;
  const whole = Number.isInteger(amount);

  return `${currency} ${numberFormat(locale, {
    maximumFractionDigits: whole ? 0 : digits,
    minimumFractionDigits: whole ? 0 : digits,
  }).format(amount)}`;
}

const BRANDS: Readonly<Record<string, string>> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  american_express: 'American Express',
  discover: 'Discover',
  diners_club: 'Diners Club',
  jcb: 'JCB',
  union_pay: 'UnionPay',
  maestro: 'Maestro',
};

const WALLETS: Readonly<Record<string, string>> = {
  paypal: 'PayPal',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
};

/** The account's payment method as a question names it, such as "Visa ending 5556". */
export function methodName(account: BillingAccount | null, t: TFunction): string {
  const method = account?.paymentMethod ?? null;
  if (method == null) return t('planAndBilling.account.methodNone');
  if (method.type !== 'card') return WALLETS[method.type] ?? t('planAndBilling.account.methodNone');
  const brand = method.brand == null ? undefined : BRANDS[method.brand];

  return brand == null
    ? t('planAndBilling.account.methodNoBrand', { last4: method.last4 ?? '' })
    : t('planAndBilling.account.method', { brand, last4: method.last4 ?? '' });
}
