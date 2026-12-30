import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

const MINUTE = 60_000;

/** The demo's hour: it starts where a state sets it and runs on, read again at each minute and as the app comes back to the front. `beforeTurn` is told before the page is drawn for another hour. */
export function useTodayClock(start: string, beforeTurn?: () => void): Date {
  const [opened] = useState(() => ({ at: Date.now(), as: Date.parse(start) }));
  const [now, setNow] = useState(() => new Date(opened.as));
  const before = useRef(beforeTurn);
  useLayoutEffect(() => {
    before.current = beforeTurn;
  });

  useEffect(() => {
    let wait: ReturnType<typeof setTimeout>;
    const read = () => opened.as + Date.now() - opened.at;
    const turnSoon = () => {
      wait = setTimeout(turn, MINUTE - (read() % MINUTE));
    };
    const turn = () => {
      before.current?.();
      setNow(new Date(read()));
      turnSoon();
    };
    turnSoon();
    const back = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      clearTimeout(wait);
      turn();
    });

    return () => {
      clearTimeout(wait);
      back.remove();
    };
  }, [opened]);

  return now;
}
