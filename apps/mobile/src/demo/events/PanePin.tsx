import {
  type ReactNode,
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';

import { type PinStore, pinStore } from './panePinStore.ts';

const PinAt = createContext<PinStore | null>(null);

export const PinProvider = PinAt.Provider;

export function usePinStore(): PinStore {
  const [store] = useState(pinStore);
  return store;
}

export function useHoldsRow(store: PinStore): boolean {
  return useSyncExternalStore(store.subscribe, () => store.get() != null);
}

/** In a pane that holds its top, drawn in the PinHost above the scroll; elsewhere, where it stands. Its contexts are the host's, so a row that reads its own provider wraps it inside. */
export function Pinned({ children, host }: { children: ReactNode; host?: StyleProp<ViewStyle> }) {
  const store = useContext(PinAt);
  const [owner] = useState(() => ({}));
  useLayoutEffect(() => {
    store?.set(owner, children, host);
  });
  useLayoutEffect(() => () => store?.clear(owner), [store, owner]);

  return store == null ? children : null;
}

export function PinHost({ store, style }: { store: PinStore; style: StyleProp<ViewStyle> }) {
  const node = useSyncExternalStore(store.subscribe, store.get);
  const own = useSyncExternalStore(store.subscribe, store.host);
  if (node == null) return null;

  return (
    <PinAt.Provider value={null}>
      <View style={[style, own]} testID="event.heldTop">
        {node}
      </View>
    </PinAt.Provider>
  );
}
