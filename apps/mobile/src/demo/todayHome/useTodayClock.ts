import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

const MINUTE = 60_000;

/** The demo's hour: it starts where a state sets it and runs on, read again at each minute and as the app comes back to the front. `beforeTurn` is told before the page is drawn for another hour, and `first` before that: the turn waits for its answer, and one that comes meanwhile is asked about after it, from the hour just drawn. */
export function useTodayClock(
  start: string,
  beforeTurn?: () => void,
  first?: (from: Date, to: Date) => Promise<void> | null,
): Date {
  const [opened] = useState(() => ({ at: Date.now(), as: Date.parse(start) }));
  const [now, setNow] = useState(() => new Date(opened.as));
  const before = useRef({ beforeTurn, first });
  useLayoutEffect(() => {
    before.current = { beforeTurn, first };
  });

  useEffect(() => {
    let [gone, asking, missed] = [false, false, false];
    let drawn = new Date(opened.as);
    let wait: ReturnType<typeof setTimeout>;
    const read = () => opened.as + Date.now() - opened.at;
    const turnSoon = () => {
      wait = setTimeout(turn, MINUTE - (read() % MINUTE));
    };
    const draw = (hour: Date) => {
      before.current.beforeTurn?.();
      drawn = hour;
      setNow(hour);
    };
    const ask = () => {
      if (asking) {
        missed = true;
        return;
      }
      const hour = new Date(read());
      const asked = before.current.first?.(drawn, hour) ?? null;
      if (asked == null) {
        draw(hour);
        return;
      }
      asking = true;
      const answered = () => {
        if (gone) return;
        asking = false;
        draw(hour);
        if (!missed) return;
        missed = false;
        ask();
      };
      void asked.then(answered, answered);
    };
    const turn = () => {
      turnSoon();
      ask();
    };
    turnSoon();
    const back = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      clearTimeout(wait);
      turn();
    });

    return () => {
      gone = true;
      clearTimeout(wait);
      back.remove();
    };
  }, [opened]);

  return now;
}
