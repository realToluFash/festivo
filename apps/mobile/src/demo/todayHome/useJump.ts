import { type RefObject, useEffect, useRef } from 'react';

const LOOK_MS = 50;
/** An animated scroll is told of a frame or two after it is asked for. */
const STILL_LOOKS = 3;
const STARTS_WITHIN_LOOKS = 10;
const CORRECTIONS = 3;
const LEAST = 1;

interface Jump {
  /** Where the page has to stand. Read again as it comes to rest, when what folds over its top is there to be measured. */
  to: () => number | null;
  lands: () => void;
}

/** Takes the page to a place on it. Until it has come to rest there and focus has moved, `isGoing` says that a press belongs to the one that sent it, and `settled` waits. */
export function useJump({
  at,
  smooth,
  scrollTo,
}: {
  at: RefObject<number>;
  smooth: boolean;
  scrollTo: (y: number, animated: boolean) => void;
}) {
  const going = useRef(false);
  const waits = useRef<ReturnType<typeof setTimeout>>(undefined);
  const told = useRef<(() => void)[]>([]);
  useEffect(() => () => clearTimeout(waits.current), []);
  const ends = () => {
    going.current = false;
    for (const tell of told.current.splice(0)) tell();
  };

  return {
    isGoing: () => going.current,
    settled: () =>
      going.current
        ? new Promise<void>((tell) => {
            told.current.push(tell);
          })
        : Promise.resolve(),
    stop: () => {
      clearTimeout(waits.current);
      ends();
    },
    go: ({ to, lands }: Jump) => {
      const first = to();
      if (going.current || first == null) return;
      going.current = true;
      const from = at.current;
      let [last, still, corrections] = [from, 0, 0];
      let before: number | null = null;
      const look = () => {
        still = at.current === last ? still + 1 : 0;
        last = at.current;
        const starts = last === from && corrections === 0 && Math.abs(first - from) >= LEAST;
        if (still >= (starts ? STARTS_WITHIN_LOOKS : STILL_LOOKS)) {
          const place = to() ?? last;
          const stays = last === before || corrections === CORRECTIONS;
          if (stays || Math.abs(place - last) < LEAST) {
            lands();
            ends();

            return;
          }
          [still, before] = [0, last];
          corrections += 1;
          scrollTo(place, false);
        }
        waits.current = setTimeout(look, LOOK_MS);
      };
      scrollTo(first, smooth);
      waits.current = setTimeout(look, LOOK_MS);
    },
  };
}
