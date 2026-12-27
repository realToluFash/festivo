import { useLayoutEffect } from 'react';

import { Notice } from '../../components/Notice.tsx';
import { readOut } from '../../components/ReadOut.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { refusedArrivalsSaid, refusedOf, showRefused, useRefusedArrivals } from './DoorRefusals.ts';
import { W, say } from './GuestsWords.ts';

/** Shows and says the warning a link asks for. Said here and not by the notice, which both door screens draw. */
export function useRefusedAsked(asked: string | undefined, state: string | undefined): void {
  useLayoutEffect(() => {
    const count = refusedOf(asked);
    if (count == null) return undefined;
    showRefused(count);
    return count === 0 ? undefined : readOut(refusedArrivalsSaid(count));
  }, [asked, state]);
}

/** Offline arrivals refused because the guest was erased first (sc-213108): a count and no names, there until Got it. */
export function RefusedArrivals() {
  const count = useRefusedArrivals();
  if (count === 0) return null;

  return (
    <Notice
      tone="attention"
      mark="!"
      title={say.refusedArrivals(count)}
      body={say.refusedWhy(count)}
      actions={
        <TextAction label={W.gotIt} onPress={() => showRefused(0)} testID="door.refused.ok" />
      }
    />
  );
}
