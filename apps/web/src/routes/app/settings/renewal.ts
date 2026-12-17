import { ApiError } from '@soirely/api-client';

const CUTOFF_MS = 30 * 60 * 1000;

export function renewalCutoff(end: string): number {
  return Date.parse(end) - CUTOFF_MS;
}

export function renewalCutoffText(end: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
  }).format(renewalCutoff(end));
}

export function isRenewalConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409 && error.is('plan_renewing');
}
