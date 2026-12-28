export interface PlanRead {
  live: () => boolean;
  replace: () => void;
  /** Ends the read, and says whether a check still waiting must end with it, unanswered. */
  end: (current: boolean) => boolean;
}

/** The plan's reads still out. A pull joins any of them, one a later read replaced too, so the last to end closes a check nothing else will answer (sc-209795). */
export function planReads() {
  let out = 0;
  let shown = false;

  return {
    show() {
      shown = true;

      return () => {
        shown = false;
      };
    },
    begin(): PlanRead {
      let live = true;
      out += 1;

      return {
        live: () => live,
        replace: () => {
          live = false;
        },
        end: (current) => {
          out -= 1;

          return live ? !current : shown && out === 0;
        },
      };
    },
  };
}
