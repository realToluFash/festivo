import type { KeptServiceTap } from './serviceTapQueue.ts';

export interface AnsweredTaps {
  /** The taps a send's answer accepted, in the order sent. */
  answered: (taps: readonly KeptServiceTap[]) => void;
  /** The view's read, which once it succeeds lets go of every tap answered before it started. */
  read: <T>(fetch: () => Promise<T>) => Promise<T>;
  /** The taps held now. */
  held: () => KeptServiceTap[];
}

/** The taps the server has accepted and the view still shows as made, until a read that started after the answer lands (sc-123009); a read already on its way, or one that fails, lets go of none. */
export function answeredTaps(
  heard: (taps: KeptServiceTap[]) => void = () => undefined,
): AnsweredTaps {
  let answers = 0;
  let held: { tap: KeptServiceTap; at: number }[] = [];

  return {
    answered: (taps) => {
      if (taps.length === 0) return;
      held = [...held, ...taps.map((tap) => ({ tap, at: ++answers }))];
      heard(held.map((one) => one.tap));
    },
    read: async (fetch) => {
      const started = answers;
      const answer = await fetch();
      const left = held.filter((one) => one.at > started);

      if (left.length !== held.length) {
        held = left;
        heard(held.map((one) => one.tap));
      }

      return answer;
    },
    held: () => held.map((one) => one.tap),
  };
}
