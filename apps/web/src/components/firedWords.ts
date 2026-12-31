import { hourContext } from '@soirely/domain';
import { useTranslation } from 'react-i18next';
import { dateLocale } from '../i18n/index.ts';

/** sc-4009: what a course fired during service reads, from `at`, its first fire, in the event's zone; null before it is fired. */
export function useFiredWords(timeZone: string): (at: string | null) => string | null {
  const { t } = useTranslation();

  return (at) => {
    if (at == null) return null;
    const time = new Intl.DateTimeFormat(dateLocale(), {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }).format(new Date(at));

    return t('service.run.firedLock', { time, ...hourContext(time) });
  };
}
