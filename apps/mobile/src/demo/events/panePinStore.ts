import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

/** The row a pane holds above its scroll, as the app's landscape header (sc-199193). */
export interface PinStore {
  get: () => ReactNode;
  /** The owner's own spacing for the host, when its row brings its gap with it. */
  host: () => StyleProp<ViewStyle>;
  set: (owner: object, node: ReactNode, host?: StyleProp<ViewStyle>) => void;
  clear: (owner: object) => void;
  subscribe: (listener: () => void) => () => void;
}

export function pinStore(): PinStore {
  let node: ReactNode = null;
  let hostStyle: StyleProp<ViewStyle> = null;
  let owner: object | null = null;
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };

  return {
    get: () => node,
    host: () => hostStyle,
    set: (by, next, style = null) => {
      owner = by;
      node = next;
      hostStyle = style;
      tell();
    },
    clear: (by) => {
      if (owner !== by) return;
      owner = null;
      node = null;
      hostStyle = null;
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
