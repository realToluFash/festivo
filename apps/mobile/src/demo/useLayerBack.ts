import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import { useSystemBack } from '../components/useSystemBack.ts';

interface Keys {
  addEventListener?: (type: 'keydown', heard: (event: { key: string }) => void) => void;
  removeEventListener?: (type: 'keydown', heard: (event: { key: string }) => void) => void;
}

/** While the screen is in front and `open`, Escape in a browser closes what is open. */
export function useEscape(open: boolean, close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useFocusEffect(
    useCallback(() => {
      if (!open) return undefined;
      const keys = globalThis as Keys;
      const escape = ({ key }: { key: string }) => {
        if (key === 'Escape') latest.current();
      };
      keys.addEventListener?.('keydown', escape);

      return () => keys.removeEventListener?.('keydown', escape);
    }, [open]),
  );
}

/** While a layer is open Android's Back, and Escape in a browser, close it instead of leaving the page. */
export function useLayerBack(open: boolean, close: () => void): void {
  useSystemBack(open, close);
  useEscape(open, close);
}
