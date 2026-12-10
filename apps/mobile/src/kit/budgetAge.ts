/** "Figures as of {time}, {age}.": the time on the 24-hour clock in the event's time zone (sc-30243, sc-98), the age in the reader's language. */
export function asOfTime(at: Date, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: timeZone === '' ? undefined : timeZone,
  }).format(at);
}

export function ageWords(at: Date, now: Date, locale: string): string {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  const minutes = Math.max(1, Math.floor((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');

  return relative.format(-Math.floor(hours / 24), 'day');
}
