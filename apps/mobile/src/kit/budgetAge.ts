/** "Figures as of {time}, {age}.": the age in the reader's language, counted from the device's now; the time is `formatTimeOfDay`'s, in the device's zone as the Offline band reads it (sc-93, sc-163260). */
export function ageWords(at: Date, now: Date, locale: string): string {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  const minutes = Math.max(1, Math.floor((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');

  return relative.format(-Math.floor(hours / 24), 'day');
}
