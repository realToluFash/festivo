import { SETTLED_MS } from './keyboard.ts';

export interface RestAfterTurn {
  /** The screen has turned. */
  turned(): void;
  /** The keys, the scroll view or the content moved, which a turn does several times before it settles. */
  moved(): void;
  cancel(): void;
}

/** Calls `rest` once a turn has settled, SETTLED_MS after the last move that followed it, and again after the next move while `rest` answers false, as it does with the keys down mid-turn. With no turn, a move rests nothing, so a person's own scroll stays (sc-154140). */
export function restAfterTurn(rest: () => Promise<boolean>): RestAfterTurn {
  let turns = 0;
  let waiting = false;
  let settled: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    clearTimeout(settled);
    settled = setTimeout(() => {
      const turn = turns;
      void rest().then((rested) => {
        if (rested && turn === turns) waiting = false;
      });
    }, SETTLED_MS);
  };

  return {
    turned: () => {
      turns += 1;
      waiting = true;
      settle();
    },
    moved: () => {
      if (waiting) settle();
    },
    cancel: () => {
      waiting = false;
      clearTimeout(settled);
    },
  };
}

export interface KeysDip {
  hidden(): void;
  shown(): void;
  turned(): void;
  cancel(): void;
}

/** Takes the scroll back to where it sat when the keys go down and return within SETTLED_MS (sc-99215), except over a turn: the content reflows, so the offset from before it points nowhere, and going back to it undoes the lift (sc-154140). The turn may be heard before, between or after the keys' two events. */
export function backAfterDip(offset: () => number, back: (y: number) => void): KeysDip {
  let before: number | null = null;
  let turning = false;
  let forget: ReturnType<typeof setTimeout> | undefined;
  let returning: ReturnType<typeof setTimeout> | undefined;
  let turnOver: ReturnType<typeof setTimeout> | undefined;

  return {
    hidden: () => {
      clearTimeout(forget);
      clearTimeout(returning);
      before = turning ? null : offset();
      forget = setTimeout(() => {
        before = null;
      }, SETTLED_MS);
    },
    shown: () => {
      const was = before;
      before = null;
      clearTimeout(forget);
      if (was == null) return;
      clearTimeout(returning);
      returning = setTimeout(() => {
        if (offset() < was) back(was);
      }, SETTLED_MS);
    },
    turned: () => {
      before = null;
      turning = true;
      clearTimeout(returning);
      clearTimeout(turnOver);
      turnOver = setTimeout(() => {
        turning = false;
      }, SETTLED_MS);
    },
    cancel: () => {
      clearTimeout(forget);
      clearTimeout(returning);
      clearTimeout(turnOver);
    },
  };
}
