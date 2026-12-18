import { nextMidnight } from '@soirely/domain';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { dateLocale } from '../i18n/index.ts';
import { offlineAsOf } from '../kit/offlineAsOf.ts';

/** "Offline · as of 18:42" while what is shown is what was last read, turning to the day's wording at midnight for a screen left open across it; nothing once it is read again (sc-5034). */
export function useOfflineAsOf(at: Date | null): string | null {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (at == null) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const turn = () => {
      setNow(new Date());
      timer = setTimeout(turn, nextMidnight().getTime() - Date.now());
    };
    turn();

    return () => clearTimeout(timer);
  }, [at]);

  return at == null ? null : offlineAsOf(t, at, now, dateLocale());
}
