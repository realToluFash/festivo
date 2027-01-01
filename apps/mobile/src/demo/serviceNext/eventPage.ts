import { goBack } from '../DemoScreen.tsx';

/** What was done at one event, and that event's own time. The page that shows it may close; this stays, and another event has its own. */
export interface EventPage<Run> {
  /** As the page last had it, which is how it opens again. */
  readonly run: Run;
  keep: (run: Run) => void;
  clock: () => string;
  /** The demo's evening goes on to a later time. */
  skipTo: (at: string) => void;
  leave: () => void;
  /** It opens over another page, so a screen reader starts at its title. */
  readonly arrives: boolean;
}

export function eventPage<Run extends { now: { at: string } }>(
  first: Run,
  { leave = goBack, arrives: over = false }: { leave?: () => void; arrives?: boolean } = {},
): EventPage<Run> {
  let [run, behind, arrives] = [first, Date.now() - Date.parse(first.now.at), over];

  return {
    get run() {
      return run;
    },
    keep: (next) => {
      run = next;
    },
    clock: () => new Date(Date.now() - behind).toISOString(),
    skipTo: (at) => {
      behind = Math.min(behind, Date.now() - Date.parse(at));
    },
    leave: () => {
      arrives = true;
      leave();
    },
    get arrives() {
      return arrives;
    },
  };
}
