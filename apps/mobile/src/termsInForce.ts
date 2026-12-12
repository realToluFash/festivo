import { useEffect, useState } from 'react';

import { api } from './api.ts';

let read: string | null | undefined;
let asked: Promise<string | null> | null = null;

/** The effective date of the Terms in force (sc-150522), read once and kept; null while they are not published, unread, or if the read failed, when founding shows no line. A failed read is asked again on the next mount. */
export function useTermsInForce(): string | null {
  const [effectiveOn, setEffectiveOn] = useState(read ?? null);

  useEffect(() => {
    if (read !== undefined) return;
    asked ??= api.termsInForce().then(
      (terms) => {
        read = terms.effectiveOn;
        return read;
      },
      (failure: unknown) => {
        asked = null;
        throw failure;
      },
    );
    let live = true;
    asked.then(
      (answer) => {
        if (live) setEffectiveOn(answer);
      },
      () => {},
    );

    return () => {
      live = false;
    };
  }, []);

  return effectiveOn ?? read ?? null;
}
