import type { TFunction } from 'i18next';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useRefused } from '../kit/doorRefused.ts';
import { acknowledgeRefused, loadRefused, sayRefused } from '../kit/doorStore.ts';
import { Notice } from './Notice.tsx';
import { readOut } from './ReadOut.tsx';
import { TextAction } from './Summary.tsx';

export function refusedArrivalsSaid(t: TFunction, count: number): string {
  return `${t('checkIn.refused', { count })}. ${t('checkIn.refusedWhy', { count })}`;
}

/** Offline arrivals refused because the guest was erased first (sc-213108): a count and no names, there until Got it. */
export function RefusedArrivals({ count, onGotIt }: { count: number; onGotIt: () => void }) {
  const { t } = useTranslation();
  if (count === 0) return null;

  return (
    <Notice
      tone="attention"
      mark="!"
      title={t('checkIn.refused', { count })}
      body={t('checkIn.refusedWhy', { count })}
      actions={<TextAction label={t('checkIn.gotIt')} onPress={onGotIt} testID="door.refused.ok" />}
    />
  );
}

/** The warning as this device keeps it for the account and event. Each total is said once, by whichever door screen is in front, so `inFront` is false on the one left under the other. */
export function useRefusedArrivals(accountId: string | null, eventId: string, inFront: boolean) {
  const { t } = useTranslation();
  const { count, said } = useRefused(accountId, eventId);
  const words = inFront && count > said ? refusedArrivalsSaid(t, count) : null;

  useEffect(() => {
    if (accountId != null) void loadRefused(accountId, eventId);
  }, [accountId, eventId]);

  useEffect(() => {
    if (words == null || accountId == null) return undefined;

    return readOut(words, { onSaid: () => void sayRefused(accountId, eventId, count) });
  }, [accountId, eventId, count, words]);

  return {
    count,
    onGotIt: () => {
      if (accountId != null) void acknowledgeRefused(accountId, eventId, count);
    },
  };
}
