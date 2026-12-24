import { useEffect, useState } from 'react';

import type { CodeCase } from './numberNoText.ts';

export const FAILS_MS = 3000;

/** WhatsApp's word that it could not deliver, arriving on the open screen. */
export function useWhatsAppFails(fails: CodeCase['fails']): {
  failed: boolean;
  sentAgain: () => void;
} {
  const [failed, setFailed] = useState(fails === 'already');
  const [sends, setSends] = useState(1);

  useEffect(() => {
    if (fails !== 'each') return;

    const told = window.setTimeout(() => setFailed(true), FAILS_MS);

    return () => window.clearTimeout(told);
  }, [fails, sends]);

  return {
    failed,
    sentAgain: () => {
      setFailed(false);
      setSends((count) => count + 1);
    },
  };
}
