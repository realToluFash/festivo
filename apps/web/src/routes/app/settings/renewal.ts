import { ApiError } from '@soirely/api-client';
import { formatLongDate, formatTimeOfDay, shortTimeZoneName } from '@soirely/domain';

const CUTOFF_MS = 30 * 60 * 1000;

export function browserZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export function renewalCutoff(end: string): number {
  return Date.parse(end) - CUTOFF_MS;
}

export function renewalCutoffText(end: string, locale: string, timeZone = browserZone()): string {
  const at = new Date(renewalCutoff(end));

  return `${formatLongDate(at, locale, timeZone)}, ${formatTimeOfDay(at, locale, timeZone)} ${shortTimeZoneName(at, timeZone)}`;
}

export function isRenewalConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409 && error.is('plan_renewing');
}
