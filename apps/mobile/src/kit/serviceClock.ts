import { clockText } from '@soirely/domain';

export function serviceClock(at: string | Date, locale: string): string {
  const format = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  return clockText(format, new Date(at));
}
