import type { Act } from './automaticFlow.ts';
import type { Resend } from './automaticWhoFlow.ts';
import { usePressedOn } from './usePressedOn.ts';

/** One finger for a review's card and for the buttons under it, wherever they stand. */
export interface ReviewGuard {
  touches: ReturnType<typeof usePressedOn>['touches'];
  meant: (one: Act) => () => void;
  send: () => void;
}

export function useReviewGuard(resend: Resend | null, act: (one: Act) => void): ReviewGuard {
  const { saying = null, moved = false, waits } = resend ?? {};
  const { touches, pressedOn, aimed } = usePressedOn(waits?.for === 'check' ? null : saying, moved);

  return {
    touches,
    meant: (one) => () => {
      if (moved ? pressedOn() === saying : aimed()) act(one);
    },
    send: () => act({ do: 'who', act: { do: 'sendAll', saying: pressedOn() } }),
  };
}
