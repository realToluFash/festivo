import type { CoveredRecord, TheirDataPage } from '@soirely/api-client';
import {
  companionShown,
  formatDay,
  formatTimeOfDay,
  hourContext,
  zoneDeviceCanFormat,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

/** How often Their data is asked again while an export prepares or an erasure runs. */
export const THEIR_POLL_MS = 3000;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const MOBILE = /^\+\d[\d\s]{6,}\d$/u;

/** Caught before anything is sent: nothing typed, or neither an email address nor a mobile number with its country code. */
export function contactFault(typed: string): 'blank' | 'invalid' | null {
  const text = typed.trim();

  if (text === '') return 'blank';

  return EMAIL.test(text) || MOBILE.test(text) ? null : 'invalid';
}

export function isTurning(page: TheirDataPage): boolean {
  return page.erasing || page.export?.state === 'preparing';
}

export function coversLine(t: TFunction, page: TheirDataPage, organisation: string): string {
  return t('theirData.covers', {
    organisation,
    records: t('theirData.records', { count: page.records.length }),
    events: t('theirData.events', { count: page.events }),
  });
}

export function coveredTitles(t: TFunction, page: TheirDataPage): string[] {
  if (page.erased) return page.records.map(() => t('theirData.erasedGuest'));

  const titles: string[] = [];
  // The API lists each holder immediately before their companions in position order.
  const companionNames: (string | null)[] = [];

  for (const record of page.records) {
    if (record.companionOf == null) companionNames.length = 0;

    if (record.companionOf == null) {
      titles.push(record.name ?? t('theirData.erasedGuest'));
    } else {
      companionNames.push(record.name);
      titles.push(companionShown(t, record.companionOf, companionNames, companionNames.length - 1));
    }
  }

  return titles;
}

/** A covered record's line: its event and day, then what ties it to them; a companion's says whose. */
export function coveredLine(t: TFunction, one: CoveredRecord, locale: string): string {
  if (one.companionOf != null) return t('theirData.companionOf', { name: one.companionOf });

  const day =
    one.eventDate == null
      ? null
      : new Intl.DateTimeFormat(locale, {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(`${one.eventDate}T00:00Z`));
  const match =
    one.match === 'email'
      ? t('theirData.sameEmail')
      : one.match === 'mobile'
        ? t('theirData.sameMobile')
        : null;

  return [one.eventName, day, match].filter((part) => part != null).join(' · ');
}

/** Whose erasure the question names: the first record that is not a companion's. */
export function erasedName(t: TFunction, page: TheirDataPage): string {
  return page.records.find((one) => one.companionOf == null)?.name ?? t('theirData.erasedGuest');
}

/** As the API writes the Ready line's expiry: the account's zone, else UTC, named as CLDR names it (sc-138899). */
export function erasedWhen(
  t: TFunction,
  at: string,
  locale: string,
  accountZone: string | null,
): string {
  const timeZone = (accountZone == null ? null : zoneDeviceCanFormat(accountZone)) ?? 'UTC';
  const moment = new Date(at);
  const time = formatTimeOfDay(moment, locale, timeZone);
  const zone =
    timeZone === 'UTC'
      ? 'UTC'
      : (new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'short' })
          .formatToParts(moment)
          .find((part) => part.type === 'timeZoneName')?.value ?? 'UTC');

  return t('theirData.erasedWhen', {
    day: formatDay(moment, locale, timeZone),
    time,
    zone,
    ...hourContext(time),
  });
}
