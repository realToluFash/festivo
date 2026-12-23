import { useContext, useLayoutEffect } from 'react';

import { afterMount } from '../afterMount.ts';
import { PushFinished } from './pushFinished.ts';

export function PushedConversationFocus({ move }: { move: (cancelled: () => boolean) => void }) {
  const finished = useContext(PushFinished);

  useLayoutEffect(() => {
    if (!finished) return undefined;
    let cancelled = false;
    const stop = afterMount(() => move(() => cancelled));

    return () => {
      cancelled = true;
      stop();
    };
  }, [finished, move]);

  return null;
}
