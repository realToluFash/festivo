import { keepsWhatLoaded } from '@soirely/domain';

type Ask = (go: () => void) => void;
type Hold = { ask: Ask; drop: () => void; close: () => void; sending: () => boolean };

/** The form in front is last: Edit opened over a guest while Add guest waits under them (sc-202199). */
const holds: Hold[] = [];
let asking: { hold: Hold; stay: (() => void) | undefined } | null = null;

function letGo(hold: Hold): void {
  const at = holds.indexOf(hold);
  if (at !== -1) holds.splice(at, 1);
  if (asking?.hold === hold) asking = null;
}

/** A form with unsaved work asks before any way out (sc-82245); `drop` lets its screen go without asking twice, and while `sending` it stays, since a discard could not stop the request (sc-7579). */
export function holdLeaving(
  ask: Ask,
  drop: () => void = () => {},
  close: () => void = () => {},
  sending: () => boolean = () => false,
): () => void {
  const hold = { ask, drop, close, sending };
  holds.push(hold);

  return () => letGo(hold);
}

function askInTurn(
  go: (discarding: boolean) => void,
  stay: (() => void) | undefined,
  removesHolder: boolean,
  discarding: boolean,
): void {
  const hold = holds.at(-1);
  if (hold == null) {
    go(discarding);
    return;
  }
  if (hold.sending()) {
    stay?.();
    return;
  }

  asking = { hold, stay };
  hold.ask(() => {
    letGo(hold);
    hold.drop();
    // The next ask shows only once this form is out of its way.
    if (!removesHolder || holds.length > 0) hold.close();
    askInTurn(go, stay, removesHolder, true);
  });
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
  askInTurn(go, stay, removesHolder, false);
}

/** A form's own Cancel, which leaves a draft held under it alone. `holding` is whether the form itself holds a change. */
export function leaveInFront(holding: boolean, close: () => void): void {
  if (asking != null) return;
  const hold = holding ? holds.at(-1) : undefined;
  if (hold == null) {
    close();
    return;
  }
  if (hold.sending()) return;

  asking = { hold, stay: undefined };
  hold.ask(() => {
    letGo(hold);
    hold.drop();
    hold.close();
  });
}

/** A re-read that fails keeps the loaded page when it never reached Soirely, or while a form on it holds unsaved work (sc-7579). */
export function failedReadKeepsPage(error: unknown): boolean {
  return keepsWhatLoaded(error) || holds.length > 0;
}

export function keptEditing(): void {
  const stay = asking?.stay;
  asking = null;
  stay?.();
}

/** A session that ended without the reader choosing it does not ask. */
export function leaveWithoutAsking(): void {
  asking = null;
  holds.splice(0).forEach((hold) => hold.drop());
}
