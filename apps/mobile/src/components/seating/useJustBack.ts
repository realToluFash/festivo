import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { RETURN_MS } from '../../unreachable.ts';

/** True for a while after the app comes back from the background: Android can fail its first requests then with the connection there, so a failure is not yet taken for being offline (sc-215610). */
export function useJustBack(): boolean {
  const [justBack, setJustBack] = useState(false);

  useEffect(() => {
    let away = AppState.currentState === 'background';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const listening = AppState.addEventListener('change', (now) => {
      if (now === 'background') away = true;
      if (now !== 'active' || !away) return;
      away = false;
      clearTimeout(timer);
      setJustBack(true);
      timer = setTimeout(() => setJustBack(false), RETURN_MS);
    });

    return () => {
      listening.remove();
      clearTimeout(timer);
    };
  }, []);

  return justBack;
}
