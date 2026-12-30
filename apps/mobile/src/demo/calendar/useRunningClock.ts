import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const MINUTE = 60_000;

/** The demo's hour, which starts where a state sets it and runs on: a new reading at every minute, and as the app comes back to the front. */
export function useRunningClock(start: string): Date {
  const [opened] = useState(() => ({ at: Date.now(), as: Date.parse(start) }));
  const [now, setNow] = useState(() => new Date(opened.as));

  useEffect(() => {
    let wait: ReturnType<typeof setTimeout>;
    const read = () => opened.as + Date.now() - opened.at;
    const next = () => {
      wait = setTimeout(turn, MINUTE - (read() % MINUTE));
    };
    const turn = () => {
      setNow(new Date(read()));
      next();
    };
    next();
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
