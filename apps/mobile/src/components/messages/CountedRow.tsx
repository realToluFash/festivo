import type { GuestMessageRow } from '@soirely/api-client';
import { type CountdownNow, countdownEdges, countdownNow } from '@soirely/domain';
import type { ReactNode } from 'react';

import { useServerNowAt } from '../../kit/serverNow.ts';

/** A list row keeps its countdown's clock to itself: kept by the screen, each second draws every message of the open conversation again (sc-134137). */
export function CountedRow({
  message,
  children,
}: {
  message: Pick<GuestMessageRow, 'id' | 'sendsAt' | 'countdownShownAt' | 'state'>;
  children: (counting: CountdownNow | null) => ReactNode;
}) {
  const counts = message.state === 'countdown';
  useServerNowAt(counts ? countdownEdges([message]) : []);

  return children(counts ? countdownNow(message) : null);
}
