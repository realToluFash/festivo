import { useEffect, useState } from 'react';

export type Wake = 'held' | 'none';

/** Asks for a screen wake lock (W3C Screen Wake Lock API) while open and again on coming back; the answer is what the browser last gave. */
export function useWakeLock(wanted: boolean): Wake {
  const [wake, setWake] = useState<Wake>(() => (navigator.wakeLock == null ? 'none' : 'held'));

  useEffect(() => {
    if (!wanted) return undefined;
    let lock: WakeLockSentinel | null = null;
    let pending = false;
    let gone = false;
    const ask = () => {
      if (gone || pending || lock != null || document.visibilityState !== 'visible') return;
      if (navigator.wakeLock == null) {
        setWake('none');

        return;
      }
      pending = true;
      navigator.wakeLock.request('screen').then(
        (got) => {
          pending = false;
          if (gone) {
            void got.release();

            return;
          }
          lock = got;
          setWake('held');
          got.addEventListener('release', () => {
            lock = null;
            if (gone) return;
            setWake('none');
            ask();
          });
        },
        () => {
          pending = false;
          if (!gone) setWake('none');
        },
      );
    };

    ask();
    document.addEventListener('visibilitychange', ask);

    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [wanted]);

  return wake;
}
