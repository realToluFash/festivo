import {
  type ReactNode,
  Children,
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';

/** What a page lays over its whole frame, header and tab bar included, as the demo's EventFrame overlay: the frame stays as it was under it (sc-125896). */
export interface FrameOverlayStore {
  set(node: ReactNode): void;
  node(): ReactNode;
  shown(): boolean;
  subscribe(listener: () => void): () => void;
}

/** Whether what a page handed over draws anything: its `{open && <Sheet/>}` children arrive as an array of falses while every sheet is shut (sc-31226). */
export function overlaysSomething(node: ReactNode): boolean {
  return Children.toArray(node).length > 0;
}

function frameOverlayStore(): FrameOverlayStore {
  let held: ReactNode = null;
  const listeners = new Set<() => void>();

  return {
    set(node) {
      held = node;
      listeners.forEach((listener) => listener());
    },
    node: () => held,
    shown: () => overlaysSomething(held),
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

/** What a page floats over the phone's tab bar and its fade, as the demo's EventFrame overlay draws a message bar, while the frame under it stays readable (sc-145506). */
export const FrameFloat = createContext<FrameOverlayStore | null>(null);

/** Lays its children over the frame for as long as it is drawn; where no frame takes an overlay, draws them where it stands. */
export function OverFrame({ children }: { children: ReactNode }) {
  return <HandedTo store={useContext(FrameOverlay)}>{children}</HandedTo>;
}

/** Floats its children over the tab bar's fade for as long as it is drawn; where no frame takes them, draws them where it stands. */
export function OverTabs({ children }: { children: ReactNode }) {
  return <HandedTo store={useContext(FrameFloat)}>{children}</HandedTo>;
}

function HandedTo({ store, children }: { store: FrameOverlayStore | null; children: ReactNode }) {
  useEffect(() => {
    store?.set(children);
  });

  useEffect(() => () => store?.set(null), [store]);

  return store == null ? children : null;
}
