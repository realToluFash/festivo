import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';

/** What a page lays over its whole frame, header and tab bar included, as the demo's EventFrame overlay: the frame stays as it was under it (sc-125896). */
export interface FrameOverlayStore {
  /** `covers`: the page under it is hidden from a screen reader while it shows; a bar laid above the tab bar's fade covers nothing. */
  set(node: ReactNode, covers?: boolean): void;
  node(): ReactNode;
  shown(): boolean;
  subscribe(listener: () => void): () => void;
}

function frameOverlayStore(): FrameOverlayStore {
  let held: ReactNode = null;
  let covering = true;
  const listeners = new Set<() => void>();

  return {
    set(node, covers = true) {
      held = node;
      covering = covers;
      listeners.forEach((listener) => listener());
    },
    node: () => held,
    shown: () => covering && held != null && held !== false,
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
  };
}

export const FrameOverlay = createContext<FrameOverlayStore | null>(null);

export function useNewFrameOverlay(): FrameOverlayStore {
  const [store] = useState(frameOverlayStore);

  return store;
}

/** Only this re-renders as the page's overlay changes, not the frame around it. */
export function FrameOverlayHost({ store }: { store: FrameOverlayStore }) {
  return useSyncExternalStore(store.subscribe, store.node);
}

export function useFrameOverlayShown(store: FrameOverlayStore): boolean {
  return useSyncExternalStore(store.subscribe, store.shown);
}

/** Lays its children over the frame for as long as it is drawn; where no frame takes an overlay, draws them where it stands. */
export function OverFrame({ children, covers = true }: { children: ReactNode; covers?: boolean }) {
  const store = useContext(FrameOverlay);

  useEffect(() => {
    store?.set(children, covers);
  });

  useEffect(() => () => store?.set(null), [store]);

  return store == null ? children : null;
}
