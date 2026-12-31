const SETTLES_MS = 200;

export interface PlaceKept {
  moves: (to: (y: number) => void) => () => void;
  scrolled: (y: number, width: number) => void;
  laidOut: (width: number, height: number) => void;
  grew: (width: number, content: number) => void;
  touched: () => void;
  /** What the page lists has changed: where it stands now is the place, and whether that is the end is known once the new list is laid out. */
  relisted: () => void;
}

/** Tells where a place is once what stands above it has changed height. */
export interface Follows {
  read: (y: number, atEnd: boolean) => void;
  /** The end is as far as the page scrolls now. */
  put: (y: number, end: number) => number;
}

/** A page turned on an iPad goes back to where it was read. The resize cuts the scroll short before the turn is known here, so a scroll heard at another width is not a person's, and neither is the one that puts the page back. */
export function placeKept(follows?: Follows): PlaceKept {
  let scrollTo: ((y: number) => void) | null = null;
  let at = 0;
  let putAt: number | null = null;
  let heard: number | null = null;
  let view = { width: 0, height: 0 };
  let content = 0;
  let listed = false;
  let wait: ReturnType<typeof setTimeout> | null = null;

  const atEnd = () => at > 0 && at + view.height >= content - 1;
  const stop = () => {
    if (wait != null) clearTimeout(wait);
    wait = null;
  };
  const putBack = () => {
    wait = null;
    heard = view.width;
    const end = content - view.height;
    putAt = Math.max(0, Math.min(follows?.put(at, end) ?? at, end));
    scrollTo?.(putAt);
  };
  const putBackSoon = () => {
    stop();
    wait = setTimeout(putBack, SETTLES_MS);
  };

  return {
    moves: (to) => {
      scrollTo = to;

      return () => {
        stop();
        scrollTo = null;
      };
    },
    scrolled: (y, width) => {
      if (wait != null || (heard != null && width !== heard)) return;
      if (putAt != null && Math.abs(y - putAt) < 1) return;
      putAt = null;
      at = Math.max(0, y);
      follows?.read(at, atEnd());
    },
    laidOut: (width, height) => {
      const turned = heard != null && width !== view.width;
      view = { width, height };
      heard ??= width;
      if (turned || wait != null) putBackSoon();
    },
    grew: (width, tall) => {
      content = tall;
      if (listed && wait == null && width === heard) follows?.read(at, atEnd());
      listed = false;
      if (wait != null) putBackSoon();
    },
    touched: () => {
      stop();
      heard = view.width;
    },
    relisted: () => {
      if (wait != null) return;
      at = putAt ?? at;
      putAt = null;
      listed = true;
      follows?.read(at, false);
    },
  };
}
