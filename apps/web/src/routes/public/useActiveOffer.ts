import type { FoundingOffer } from '@soirely/api-client';
import { useEffect, useState } from 'react';

import { offerEndsAt } from './pricing.ts';

export function useActiveOffer(offer: FoundingOffer | null): FoundingOffer | null {
  const [expired, setExpired] = useState<string>();
  useEffect(() => {
    if (offer == null) return;
    let timer: number;
    const check = () => {
      window.clearTimeout(timer);
      const remaining = offerEndsAt(offer) - Date.now();
      if (remaining <= 0) {
        setExpired(offer.lastStart);
      } else {
        timer = window.setTimeout(check, Math.min(remaining, 2_147_483_647));
      }
    };

    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [offer]);

  return offer != null && offer.lastStart !== expired ? offer : null;
}
