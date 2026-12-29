import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { RETURN_MS } from '../../unreachable.ts';

/** True from when the app goes to the background until a while after it is back: Android can call the connection lost, or fail the first requests, with the connection there, and can say so before it says the app is back (sc-215610). */
export function useJustBack(): boolean {
  const [justBack, setJustBack] = useState(() => AppState.currentState === 'background');

  useEffect(() => {
    let away = AppState.currentState === 'background';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const listening = AppState.addEventListener('change', (now) => {
      if (now === 'background') {
        away = true;
        clearTimeout(timer);
        setJustBack(true);
      }
      if (now !== 'active' || !away) return;
      away = false;
      timer = setTimeout(() => setJustBack(false), RETURN_MS);
    });

    return () => {
      listening.remove();
      clearTimeout(timer);
    };
  }, []);

  return justBack;
}
