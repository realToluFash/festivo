import { TURNED_MS } from '../layerHooks.ts';

export interface KeptPlace {
  keep: (y: number) => void;
  goBack: (scrollTo: (y: number) => void) => void;
  /** For each time the body is laid out: as the keys go and the foot returns, it is cut short on the way. */
  laidOut: () => void;
  touched: () => void;
}

/** Where a body was before a form took it elsewhere, gone back to until it settles or is touched. */
export function keptPlace(): KeptPlace {
  let kept: number | null = null;
  let scrollTo: ((y: number) => void) | null = null;
  let settling: ReturnType<typeof setTimeout> | null = null;
  const land = () => {
    if (settling != null && kept != null) scrollTo?.(kept);
  };
  const stop = () => {
    if (settling != null) clearTimeout(settling);
    settling = null;
  };

  return {
    keep: (y) => {
      if (settling == null) kept = y;
      stop();
    },
    goBack: (to) => {
      stop();
      scrollTo = to;
      settling = setTimeout(() => {
        land();
        settling = null;
      }, TURNED_MS);
    },
    laidOut: land,
    touched: stop,
  };
}
