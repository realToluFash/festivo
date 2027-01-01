import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

interface Keys {
  addEventListener?: (type: 'keydown', heard: (event: { key: string }) => void) => void;
  removeEventListener?: (type: 'keydown', heard: (event: { key: string }) => void) => void;
}

/** While a layer is open Android's Back, and Escape in a browser, close it instead of leaving the page. */
export function useLayerBack(open: boolean, close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current();

      return true;
    });
    const keys = globalThis as Keys;
    const escape = ({ key }: { key: string }) => {
      if (key === 'Escape') latest.current();
    };
    keys.addEventListener?.('keydown', escape);

    return () => {
      back.remove();
      keys.removeEventListener?.('keydown', escape);
    };
  }, [open]);
}
