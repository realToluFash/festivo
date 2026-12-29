const REPEAT_MS = 500;

/** The rest of a repeated tap, once its first press has taken away what it was on: whatever moved up under the finger is not pressed. */
export function repeatedTap(): { began: () => void; goesOn: () => boolean } {
  let last = -Infinity;

  return {
    began: () => {
      last = Date.now();
    },
    goesOn: () => {
      const now = Date.now();
      if (now - last >= REPEAT_MS) return false;
      last = now;

      return true;
    },
  };
}
