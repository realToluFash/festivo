const SETTLES_MS = 200;

export interface PlaceKept {
  moves: (to: (y: number) => void) => () => void;
  scrolled: (y: number, width: number) => void;
  laidOut: (width: number, height: number) => void;
  grew: (content: number) => void;
  touched: () => void;
}

/** A page turned on an iPad goes back to where it was read. The resize cuts the scroll short before the turn is known here, so a scroll heard at another width is not a person's, and neither is the one that puts the page back. */
export function placeKept(): PlaceKept {
  let scrollTo: ((y: number) => void) | null = null;
  let at = 0;
  let putAt: number | null = null;
  let heard: number | null = null;
  let view = { width: 0, height: 0 };
  let content = 0;
  let wait: ReturnType<typeof setTimeout> | null = null;

  const stop = () => {
    if (wait != null) clearTimeout(wait);
    wait = null;
  };
  const putBack = () => {
    wait = null;
    heard = view.width;
    putAt = Math.max(0, Math.min(at, content - view.height));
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
    },
    laidOut: (width, height) => {
      const turned = heard != null && width !== view.width;
      view = { width, height };
      heard ??= width;
      if (turned || wait != null) putBackSoon();
    },
    grew: (tall) => {
      content = tall;
      if (wait != null) putBackSoon();
    },
    touched: () => {
      stop();
      heard = view.width;
    },
  };
}
