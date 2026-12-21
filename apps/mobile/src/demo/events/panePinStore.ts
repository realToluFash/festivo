import type { ReactNode } from 'react';

/** The row a pane holds above its scroll, as the app's landscape header (sc-199193). */
export interface PinStore {
  get: () => ReactNode;
  set: (owner: object, node: ReactNode) => void;
  clear: (owner: object) => void;
  subscribe: (listener: () => void) => () => void;
}

export function pinStore(): PinStore {
  let node: ReactNode = null;
  let owner: object | null = null;
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };

  return {
    get: () => node,
    set: (by, next) => {
      owner = by;
      node = next;
      tell();
    },
    clear: (by) => {
      if (owner !== by) return;
      owner = null;
      node = null;
      tell();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
