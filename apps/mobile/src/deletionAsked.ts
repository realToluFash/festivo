import type { RefObject } from 'react';

import type { ScreenReaderTarget } from './components/screenReaderFocus.ts';

type Asked = (opener: RefObject<ScreenReaderTarget | null>) => void;

let host: Asked | null = null;

/** From a sheet that closes as it asks, so the flow cannot be drawn inside it; the root layout draws it. */
export function askToDelete(opener: RefObject<ScreenReaderTarget | null>): void {
  host?.(opener);
}

export function hostDeletion(asked: Asked): () => void {
  host = asked;

  return () => {
    if (host === asked) host = null;
  };
}
