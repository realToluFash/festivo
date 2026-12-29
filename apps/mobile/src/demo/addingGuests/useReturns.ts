import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
  moveTabletKeys,
} from '../../components/screenReaderFocus.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';

/** The screen reader goes to the title as a layer arrives, and back to what opened another over it as that goes. With `keys`, an iPad's keyboard goes back too: `Behind` sees to Android's. */
export function useReturns(covered: boolean, { keys = false } = {}) {
  const phone = useShellLayout() === 'phone';
  const backWithKeys = keys && !phone && Platform.OS === 'ios';
  const title = useRef<TextHandle>(null);
  const from = useRef<ScreenReaderTarget | null>(null);
  const onFrom = useCallback((view: ScreenReaderTarget | null) => {
    from.current = view;
  }, []);

  useEffect(() => {
    if (covered) return undefined;
    const move = setTimeout(() => {
      moveScreenReaderFocus(from.current ?? title.current);
      if (backWithKeys && from.current != null) moveTabletKeys(from.current);
      from.current = null;
    }, SETTLED_MS);

    return () => clearTimeout(move);
  }, [covered, backWithKeys]);

  return { title, onFrom };
}
