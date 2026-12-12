import { useEffect, useState } from 'react';

import { api } from './api.ts';

let read: string | null | undefined;
let asked: Promise<string | null> | null = null;

/** The effective date of the Terms in force (sc-150522), read once and kept; null while they are not published, still loading, or when the read failed, so no line shows and founding accepts nothing. */
export function useTermsInForce(): string | null {
  const [effectiveOn, setEffectiveOn] = useState(read ?? null);

  useEffect(() => {
    if (read !== undefined) return;
    asked ??= api.termsInForce().then(
      (terms) => {
        read = terms.effectiveOn;
        return read;
      },
      () => {
        asked = null;
        return null;
      },
    );
    let live = true;
    void asked.then((date) => {
      if (live) setEffectiveOn(date);
    });

    return () => {
      live = false;
    };
  }, []);

  return effectiveOn;
}

export function forgetTermsInForce(): void {
  read = undefined;
  asked = null;
}
