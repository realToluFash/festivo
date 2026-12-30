import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

const MINUTE = 60_000;

/** The demo's hour: it starts where a state sets it and runs on, read again at each minute and as the app comes back to the front. `beforeTurn` is told before the page is drawn for another hour, and `first` before that: the turn waits for its answer. */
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
    let [gone, drawn] = [false, new Date(opened.as)];
    let wait: ReturnType<typeof setTimeout>;
    const read = () => opened.as + Date.now() - opened.at;
    const turnSoon = () => {
      wait = setTimeout(turn, MINUTE - (read() % MINUTE));
    };
    const draw = () => {
      if (gone) return;
      before.current.beforeTurn?.();
      drawn = new Date(read());
      setNow(drawn);
    };
    const turn = () => {
      turnSoon();
      const asked = before.current.first?.(drawn, new Date(read())) ?? null;
      if (asked == null) draw();
      else void asked.then(draw, draw);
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
