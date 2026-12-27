import { useCallback, useEffect, useRef } from 'react';

/** `run` at once, then at most once every `ms` however often it is asked for, the last ask never dropped: a stream of hub messages reads again on a pace its reads can finish at. */
export function useAtMostEvery(run: () => void, ms: number): () => void {
  const latest = useRef(run);
  const ranAt = useRef(Number.NEGATIVE_INFINITY);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latest.current = run;
  });

  useEffect(
    () => () => {
      if (timer.current != null) clearTimeout(timer.current);
    },
    [],
  );

  return useCallback(() => {
    if (timer.current != null) return;
    const wait = ranAt.current + ms - Date.now();
    const go = () => {
      timer.current = null;
      ranAt.current = Date.now();
      latest.current();
    };

    if (wait <= 0) go();
    else timer.current = setTimeout(go, wait);
  }, [ms]);
}
