import { type RefObject, useContext, useEffect, useRef, useState } from 'react';
import type { ScrollViewInstance, ViewInstance } from 'react-native';

import { keepInsideEnd, restOverToast } from '../../components/intoView.ts';
import { ToastTop } from '../toastTop.ts';

/** The row a save goes back to, a new object for each save. */
export interface SavedRow {
  row: () => ViewInstance | null;
}

/** While a toast is up the page's foot has room to scroll any row above it, and the row just saved rests there, so it can be pressed again at once (sc-190508). */
export function useClearOfToast(
  scroll: RefObject<ScrollViewInstance | null>,
  saved: SavedRow | null,
): { room: number; onOffset: (y: number) => void; onContentSizeChange: () => void } {
  const top = useContext(ToastTop);
  const offset = useRef(0);
  const origin = useRef(0);
  const [room, setRoom] = useState(0);
  const given = useRef(0);
  const laidOut = useRef<(() => void) | null>(null);

  useEffect(() => {
    const sight = { ref: scroll, offset, origin };
    let gone = false;
    const give = (wanted: number, then: () => void) => {
      if (wanted === given.current) return then();
      given.current = wanted;
      laidOut.current = then;
      setRoom(wanted);
    };
    if (top == null) {
      if (given.current > 0) give(0, () => keepInsideEnd(sight));
      return undefined;
    }
    const rest = () => {
      if (gone || saved == null) return;
      restOverToast(sight, saved.row(), top, given.current, (found) => {
        if (!gone && found?.to != null) scroll.current?.scrollTo({ y: found.to, animated: false });
      });
    };
    scroll.current?.getNativeScrollRef()?.measureInWindow((_x, y, _width, height) => {
      if (!gone) give(Math.max(0, Math.ceil(y + height - top)), rest);
    });

    return () => {
      gone = true;
    };
  }, [top, saved, scroll]);

  return {
    room,
    onOffset: (y) => {
      offset.current = y;
    },
    onContentSizeChange: () => {
      const then = laidOut.current;
      laidOut.current = null;
      then?.();
    },
  };
}
