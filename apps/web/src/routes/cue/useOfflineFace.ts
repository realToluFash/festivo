import { useEffect } from 'react';

export const OFFLINE_FACE = '600 20px "Instrument Sans"';

/** The offline line is the only text in this weight, so without this the browser first asks for the file with no network to fetch it. */
export function useOfflineFace(): void {
  useEffect(() => {
    document.fonts?.load?.(OFFLINE_FACE).catch(() => undefined);
  }, []);
}
