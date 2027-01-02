import {
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { keepFocusIn } from './dialogFocus.ts';
import { useMatches } from './phoneWidth.ts';

interface Layers {
  stack: readonly string[];
  push: (id: string) => void;
  pop: (id: string) => void;
  host: HTMLElement | null;
}

export const LayersContext = createContext<Layers>({
  stack: [],
  push() {},
  pop() {},
  host: null,
});

/** A desk page's dialogs: the stack they take turns on, and the host they draw in. */
export function useDeskLayers(): {
  layers: Layers;
  covered: boolean;
  setHost: (host: HTMLElement | null) => void;
} {
  const [stack, setStack] = useState<readonly string[]>([]);
  const push = useCallback(
    (id: string) => setStack((now) => [...now.filter((one) => one !== id), id]),
    [],
  );
  const pop = useCallback((id: string) => setStack((now) => now.filter((one) => one !== id)), []);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const layers = useMemo(() => ({ stack, push, pop, host }), [stack, push, pop, host]);

  return { layers, covered: stack.length > 0, setHost };
}

/** A dialog takes the top of the stack while it is open: everything under it is inert. */
export function useLayer(): boolean {
  const id = useId();
  const { stack, push, pop } = useContext(LayersContext);

  useLayoutEffect(() => {
    push(id);

    return () => pop(id);
  }, [id, push, pop]);

  return stack.length > 0 && stack.at(-1) !== id;
}

/** A focus timer can outlive its page: a test's document is torn down while one is still due. */
function pageGone(): boolean {
  return typeof document === 'undefined';
}

let pressed: Element | null = null;

// Safari does not focus a button it clicks, so the opener falls back to the control the click landed on.
if (!pageGone()) {
  document.addEventListener(
    'click',
    (event) => {
      pressed =
        event.target instanceof Element
          ? event.target.closest('button, a[href], input, select, textarea, [tabindex]')
          : null;
      window.setTimeout(() => {
        pressed = null;
      }, 0);
    },
    true,
  );
}

// A dialog that replaces another in one commit (a confirm's loading step giving way to the confirm) returns focus where the first one would have.
let closing: Element | null = null;

function openerNow(): Element | null {
  const active = document.activeElement;

  return active == null || active === document.body ? (pressed ?? active) : active;
}

/** Focus goes in and comes back to the opener, or to the page's title when the opener has gone, unless what the dialog did has already put it somewhere; only the top layer hears Escape and Tab. */
export function useDeskDialog(
  dialog: RefObject<HTMLElement | null>,
  first: RefObject<HTMLElement | null>,
  onDismiss: () => void,
  locked = false,
): boolean {
  const covered = useLayer();

  useLayoutEffect(() => {
    if (covered) return;

    const keys = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !locked) {
        event.preventDefault();
        onDismiss();
      }
      if (event.key === 'Tab' && dialog.current != null) keepFocusIn(dialog.current, event);
    };

    document.addEventListener('keydown', keys);

    return () => document.removeEventListener('keydown', keys);
  }, [covered, dialog, locked, onDismiss]);

  const opener = useRef<Element | null>(null);
  const open = useRef(false);

  useLayoutEffect(() => {
    opener.current ??= closing ?? openerNow();
    open.current = true;
    const back = (tries: number): void => {
      if (pageGone()) return;
      const to = opener.current;
      if (open.current) return;
      if (!focusLost()) return;
      if (!(to instanceof HTMLElement || to instanceof SVGElement) || !to.isConnected) {
        document.querySelector<HTMLElement>('.desk-main h1')?.focus();
      } else if (to.closest('[inert]') == null) to.focus();
      else if (tries > 0) window.requestAnimationFrame(() => back(tries - 1));
    };

    return () => {
      open.current = false;
      closing = opener.current;
      window.setTimeout(() => {
        closing = null;
        back(5);
      }, 0);
    };
  }, []);

  const entered = useRef(false);

  useEffect(() => {
    if (covered || entered.current) return;
    entered.current = true;
    (first.current ?? dialog.current)?.focus();
  }, [covered, dialog, first]);

  return covered;
}

/** Focus once the closing layer's inert has lifted from the page, waiting a few frames at most. */
export function focusWhenFree(target: () => HTMLElement | SVGElement | null): void {
  const attempt = (tries: number): void => {
    if (pageGone()) return;
    const to = target();
    if (to?.isConnected === true && to.closest('[inert]') == null) to.focus();
    else if (tries > 0) window.requestAnimationFrame(() => attempt(tries - 1));
  };

  window.setTimeout(() => attempt(5), 0);
}

export function focusLost(): boolean {
  return document.activeElement == null || document.activeElement === document.body;
}

/** Focus is where a reload put it, or on nothing: its answer may move focus only then, never from where a person moved it (sc-119000). */
export function stillHeld(on: Element | null): boolean {
  return focusLost() || (on != null && document.activeElement === on);
}

function takeFocus(to: () => HTMLElement | null): boolean {
  const there = to();

  if (there?.isConnected !== true || there.closest('[inert]') != null) return false;
  there.focus();
  return true;
}

/** A successor takes focus in the commit that draws its holder away, never leaving it on the body (sc-109521); from a layout effect pass `committed`, as this hook's effect may have run already. */
export function useHandOver(): (
  to: () => HTMLElement | null,
  options?: { committed?: boolean },
) => void {
  const handOff = useRef<(() => HTMLElement | null) | null>(null);

  useLayoutEffect(() => {
    const to = handOff.current;

    if (to != null && takeFocus(to)) handOff.current = null;
  });
  return useCallback((to: () => HTMLElement | null, options?: { committed?: boolean }) => {
    if (options?.committed === true && takeFocus(to)) {
      handOff.current = null;
      return;
    }
    handOff.current = to;
    const attempt = (tries: number): void => {
      if (pageGone() || handOff.current !== to) return;
      if (takeFocus(to)) handOff.current = null;
      else if (tries > 0) window.requestAnimationFrame(() => attempt(tries - 1));
      else handOff.current = null;
    };

    window.setTimeout(() => attempt(5), 0);
  }, []);
}

/** From 1536, Members' list and the picked person sit side by side. */
export function useDeskSplit(): boolean {
  return useMatches('(width >= 96rem)');
}
