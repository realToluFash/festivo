import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';

export interface LiveWidth {
  width: number;
  ref: RefObject<ViewInstance | null>;
  onLayout: () => void;
}

/** A box's width, read in the commit that changes it. A turn lays the page out more than once and its onLayout events come late, so each one reads the box again rather than trust the width it carries (sc-219873). */
export function useLiveWidth(): LiveWidth {
  useSafeAreaFrame();
  useSafeAreaInsets();
  const ref = useRef<ViewInstance>(null);
  const [width, setWidth] = useState(0);
  const read = () => {
    const live = Math.ceil(ref.current?.getBoundingClientRect().width ?? 0);
    if (live > 0) setWidth(live);
  };

  useLayoutEffect(read);

  return { width, ref, onLayout: read };
}
