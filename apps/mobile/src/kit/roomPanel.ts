import { SETTLED_MS } from './keyboard.ts';

/** A table's panel in Service's room on a tablet: the table it shows, the request it opens on, and the stop that opened it. */
export interface RoomPanel {
  open: { key: string; top: string | null } | null;
  /** Where keyboard focus is kept: what opened the open panel, or where the last close put it. */
  keys: string | null;
}

export const NO_PANEL: RoomPanel = { open: null, keys: null };

/** `from` is the plan's table, its row in List, or an alert's Go to table. */
export function openedPanel(key: string, top: string | null, from: string): RoomPanel {
  return { open: { key, top }, keys: from };
}

export type OpenedFocus = 'panel' | 'panelKeys';

export function focusOnOpen(moveKeyboard: boolean, openerCovered: boolean): OpenedFocus {
  return moveKeyboard && openerCovered ? 'panelKeys' : 'panel';
}

export function movePanelKeys(screenReader: boolean | null, hadKeys: boolean): boolean {
  return screenReader !== true || hadKeys;
}

export function movePanelKeysOnOpen(
  screenReader: boolean | null,
  focusedStop: string | null,
  opener: string,
  disappearingAlertStops: readonly string[],
): boolean {
  const focusWillBeCovered =
    focusedStop != null && (focusedStop === opener || disappearingAlertStops.includes(focusedStop));

  return movePanelKeys(screenReader, focusWillBeCovered);
}

/** A blur and the focus that follows it arrive together; one further apart was not a single Tab. */
export const STRAY_MS = 500;

export function panelHadKeysAtTurn(
  focusedPanelStop: string | null,
  focusedStop: string | null,
  panelLeft: { at: number } | null,
  turnedAt: number,
): boolean {
  // The old window can blur the panel before the shape change reaches JavaScript.
  return (
    focusedPanelStop != null ||
    (focusedStop == null && panelLeft != null && turnedAt - panelLeft.at < STRAY_MS)
  );
}

/** Closing ends the panel: nothing stays chosen for a later turn to open again (sc-157591, Decided 12 Dec). Focus goes back to what opened the card upright, and to the table on its side (sc-146603). */
export function closedPanel(panel: RoomPanel, upright: boolean): RoomPanel {
  const table = panel.open?.key ?? null;

  return { open: null, keys: upright ? (panel.keys ?? table) : (table ?? panel.keys) };
}

/** A stop taking keyboard focus on the page, so a turn puts focus back there rather than where the last close did. */
export function keysOn(panel: RoomPanel, stop: string): RoomPanel {
  return panel.open != null || panel.keys === stop ? panel : { ...panel, keys: stop };
}

/** A stop that kept the keys and lost them to one the room does not hear, such as a tab or **Fire starter**: a later turn leaves focus where it is rather than pulling it back. */
export function keysLeft(panel: RoomPanel, stop: string): RoomPanel {
  return panel.open != null || panel.keys !== stop ? panel : { ...panel, keys: null };
}

/** Where focus goes once the tablet turns: into the panel that went with it, or to the stop it was kept on (sc-114849, sc-157591). */
export function focusAfterTurn(panel: RoomPanel): 'panel' | string | null {
  return panel.open != null ? 'panel' : panel.keys;
}

/** What a press in the panel waits for before the keys move: a taken request losing **I’ll do it**, a closed one leaving the list, or the card's buttons it has now. */
export type PressSettles = 'taken' | 'leaves' | 'stays';

/** Where the keys go once a press in a table's panel took its button away (sc-169348), by the open requests with buttons before the press and now: the same request while it has buttons, then the one below it, then the one above, then any left, and null for the panel's Close. */
export function keysAfterPress(
  before: readonly string[],
  pressed: string,
  now: readonly string[],
): string | null {
  if (now.includes(pressed)) return pressed;
  const at = before.indexOf(pressed);
  const below = before.slice(at + 1).find((id) => now.includes(id));
  const above = before
    .slice(0, Math.max(0, at))
    .reverse()
    .find((id) => now.includes(id));

  return below ?? above ?? now[0] ?? null;
}

/** What a take, Done or Decline request's answer leaves to settle, waiting on a failed one until the lead presses something else; null where the pressed button is still there, so the keys stay on it. */
export function pressSettles(
  press: 'take' | 'done' | 'decline',
  answer: string,
): PressSettles | null {
  // A press that ran out of wait may still land, and the read after it shows where it did.
  if (press === 'take' && answer !== 'takeClosed')
    return answer === 'taken' || answer === 'notTaken' || answer === 'failed' ? 'taken' : null;
  if (
    answer === 'closed' ||
    answer === 'notClosed' ||
    answer === 'takeClosed' ||
    answer === 'failed'
  )
    return 'leaves';
  // A refused decline closes its form, and a plate's refused Done leaves only Decline.
  if (answer === 'stage' || answer === 'flag') return 'stays';

  return press === 'decline' && answer === 'refused' ? 'stays' : null;
}
const DOCKED_KEYS_ATTEMPTS = 8;
const DOCKED_KEYS_RETRY_MS = 250;

export function focusDockedAlertPanel({
  moveKeysToClose,
  panelHasKeys,
  focusHeading,
  releaseAlert,
}: {
  moveKeysToClose: (() => void) | null;
  panelHasKeys: () => boolean;
  focusHeading: (active: () => boolean) => Promise<void>;
  releaseAlert: () => void;
}): () => void {
  let active = true;
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout>;

  const handoff = async () => {
    await focusHeading(() => active);
    if (!active) return;
    timer = setTimeout(() => {
      // Removing the focused opener sends Android to the page's first control.
      if (moveKeysToClose == null || panelHasKeys()) releaseAlert();
    }, SETTLED_MS);
  };

  const waitForKeys = () => {
    if (moveKeysToClose == null || panelHasKeys() || attempts === DOCKED_KEYS_ATTEMPTS) {
      timer = setTimeout(() => void handoff(), SETTLED_MS);
      return;
    }
    attempts++;
    moveKeysToClose();
    timer = setTimeout(waitForKeys, DOCKED_KEYS_RETRY_MS);
  };

  waitForKeys();
  return () => {
    active = false;
    clearTimeout(timer);
  };
}
