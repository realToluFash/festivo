import { useState } from 'react';

/** Whether the host has brought the keys back up since the last refused Send: the page opens at each refusal once (sc-199878). */
export function useRefusalLeft(refusal: number | null, keysUp: boolean): boolean {
  const [seen, setSeen] = useState({ refusal, keysUp, left: false });
  if (seen.refusal === refusal && seen.keysUp === keysUp) return seen.left;
  const left = seen.refusal === refusal && (seen.left || (keysUp && !seen.keysUp));
  setSeen({ refusal, keysUp, left });

  return left;
}
