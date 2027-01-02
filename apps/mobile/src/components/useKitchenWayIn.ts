import { type RefCallback, useCallback, useEffect, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import type { KitchenWayIn } from '../kit/kitchenSheet.ts';
import type { EventPlace } from '../kit/eventNav.ts';
import { SETTLED_MS } from './Screen.tsx';
import { moveScreenReaderFocus } from './screenReaderFocus.ts';

/** How long Back waits for its row or pill, whose dates or picks are read again, before it leaves focus where it is. */
const WAY_IN_AT_MOST_MS = 5000;

/** Which way Kitchen sheet was opened, and the row or pill a screen reader goes back to (sc-209019). Any area but Menu closes it. */
export function useKitchenWayIn(area: EventPlace) {
  const [from, setFrom] = useState<KitchenWayIn | null>(null);
  const [was, setWas] = useState(area);
  const returning = useRef<{ to: KitchenWayIn; until: number } | null>(null);
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  if (area !== was) {
    setWas(area);
    if (was === 'menu') setFrom(null);
  }
  useEffect(() => () => clearTimeout(settling.current), []);

  const land = useCallback((way: KitchenWayIn, node: ViewInstance | null) => {
    const back = returning.current;
    if (node == null || back?.to !== way) return;
    returning.current = null;
    if (Date.now() > back.until) return;
    settling.current = setTimeout(() => moveScreenReaderFocus(node), SETTLED_MS);
  }, []);
  const rowRef: RefCallback<ViewInstance> = useCallback((node) => land('overview', node), [land]);
  const pillRef: RefCallback<ViewInstance> = useCallback((node) => land('menu', node), [land]);
  const open = (way: KitchenWayIn) => {
    clearTimeout(settling.current);
    returning.current = null;
    setFrom(way);
  };
  const close = () => {
    if (from != null) returning.current = { to: from, until: Date.now() + WAY_IN_AT_MOST_MS };
    setFrom(null);
  };

  const leave = () => setFrom(null);

  return { from: area === 'menu' ? from : null, open, close, leave, rowRef, pillRef };
}
