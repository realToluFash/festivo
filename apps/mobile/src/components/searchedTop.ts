import { type RefObject, useEffect, useRef } from 'react';
import type { FlatListInstance } from 'react-native';

/** The ref for a searched list, which goes back to its first row each time what is searched for changes. */
export function useSearchedTop(wanted: string): RefObject<FlatListInstance | null> {
  const list = useRef<FlatListInstance>(null);
  const was = useRef(wanted);

  useEffect(() => {
    if (was.current === wanted) return;
    was.current = wanted;
    list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [wanted]);

  return list;
}
