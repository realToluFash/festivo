import { keepsWhatLoaded } from '@soirely/domain';

type Ask = (go: () => void) => void;
type Hold = { ask: Ask; drop: () => void; close: () => void; sending: () => boolean };

let held: Hold | null = null;
let asking: { stay: (() => void) | undefined } | null = null;

/** A form with unsaved work asks before any way out (sc-82245); `drop` lets its screen go without asking twice, and while `sending` it stays, since a discard could not stop the request (sc-7579). */
export function holdLeaving(
  ask: Ask,
  drop: () => void = () => {},
  close: () => void = () => {},
  sending: () => boolean = () => false,
): () => void {
  const hold = { ask, drop, close, sending };
  held = hold;

  return () => {
    if (held !== hold) return;
    held = null;
    asking = null;
  };
}

/** `go` hears whether work was discarded; it can leave the form's screen mounted, so a discard shuts the form first. */
export function leaveThen(
  go: (discarding: boolean) => void,
  stay?: () => void,
  removesHolder = false,
): void {
  if (asking != null) {
    stay?.();
    return;
  }
  const hold = held;
  if (hold == null) {
    go(false);
    return;
  }
  if (hold.sending()) {
    stay?.();
    return;
  }

  asking = { stay };
  hold.ask(() => {
    if (held === hold) held = null;
    asking = null;
    hold.drop();
    if (!removesHolder) hold.close();
    go(true);
  });
}

/** A re-read that fails keeps the loaded page when it never reached Soirely, or while a form on it holds unsaved work (sc-7579). */
export function failedReadKeepsPage(error: unknown): boolean {
  return keepsWhatLoaded(error) || held != null;
}

export function keptEditing(): void {
  const stay = asking?.stay;
  asking = null;
  stay?.();
}

/** A session that ended without the reader choosing it does not ask. */
export function leaveWithoutAsking(): void {
  const hold = held;
  held = null;
  asking = null;
  hold?.drop();
}
