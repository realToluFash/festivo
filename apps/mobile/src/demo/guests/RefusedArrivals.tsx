import { useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { readOut } from '../../components/ReadOut.tsx';
import { RefusedArrivals, refusedArrivalsSaid } from '../../components/RefusedArrivals.tsx';
import { refusedOf, showRefused, useRefusedArrivals } from './DoorRefusals.ts';

/** Shows and says the warning a link asks for. Said here and not by the notice, which both door screens draw. */
export function useRefusedAsked(asked: string | undefined, state: string | undefined): void {
  const { t } = useTranslation();
  useLayoutEffect(() => {
    const count = refusedOf(asked);
    if (count == null) return undefined;
    showRefused(count);
    return count === 0 ? undefined : readOut(refusedArrivalsSaid(t, count));
  }, [asked, state, t]);
}

export function ShownRefusedArrivals() {
  return <RefusedArrivals count={useRefusedArrivals()} onGotIt={() => showRefused(0)} />;
}
