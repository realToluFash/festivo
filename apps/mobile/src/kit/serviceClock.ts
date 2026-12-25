import { formatTimeOfDay } from '@soirely/domain';

/** Names the device's zone on every call, since `formatTimeOfDay` keeps its formatter and would hold the old zone when the phone changes zone mid-service. */
export function serviceClock(at: string | Date, locale: string): string {
  return formatTimeOfDay(at, locale, Intl.DateTimeFormat().resolvedOptions().timeZone);
}
