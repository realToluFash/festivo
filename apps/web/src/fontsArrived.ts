import { useEffect, useState } from 'react';

/** Draws once more as each font arrives, so text measured in the fallback is measured again; the count is how many have. */
export function useFontsArrived(fonts: readonly string[]): number {
  const [arrived, setArrived] = useState(0);

  useEffect(() => {
    let live = true;
    const arrive = () => {
      if (live) setArrived((n) => n + 1);
    };
    // `ready` is already settled on a cold load before a face is asked for, so each face is waited for as well.
    void document.fonts?.ready.then(arrive);
    for (const font of fonts) void document.fonts?.load?.(font).then(arrive);

    return () => {
      live = false;
    };
  }, [fonts]);

  return arrived;
}
