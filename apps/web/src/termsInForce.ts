import { useEffect, useState } from 'react';

import { api } from './api.ts';

/** The effective date of the Terms in force (sc-150522), asked afresh each time `open` turns true and never kept between openings, so a date the owner changes reaches the next opening. Null while unpublished, unread, or when the read failed: founding then shows no line and accepts nothing. */
export function useTermsInForce(open = true): string | null {
  const [effectiveOn, setEffectiveOn] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    api.termsInForce().then(
      (terms) => {
        if (live) setEffectiveOn(terms.effectiveOn);
      },
      () => {},
    );

    return () => {
      live = false;
      setEffectiveOn(null);
    };
  }, [open]);

  return effectiveOn;
}
