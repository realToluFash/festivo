export function arrivalFocusKey(
  backKey: string,
  hasDetail: boolean,
  openedOnCancel: boolean,
  waitsForHeading = false,
) {
  return openedOnCancel || backKey === '' || (waitsForHeading && !hasDetail)
    ? ''
    : `${backKey}.${String(hasDetail)}`;
}

/** The message whose countdown's Cancel had the screen reader's focus as the countdown went (sc-147622). */
let held: string | null = null;
const watching = new Set<() => void>();

/** The Cancel has gone with its countdown over: its focus goes to the message, if the Cancel had it. */
export function cancelWent(id: string, hadFocus: boolean): void {
  const now = hadFocus ? id : held === id ? null : held;
  if (now === held) return;
  held = now;
  for (const told of watching) told();
}

/** Whether the bubble of `id` is to take the screen reader's focus. */
export function takesFocus(id: string): boolean {
  return held === id;
}

/** Its bubble has the focus and the message reads as sent: nothing moves it again. */
export function focusSettled(id: string): void {
  if (held === id) held = null;
}

export function watchFocusAtZero(told: () => void): () => void {
  watching.add(told);

  return () => watching.delete(told);
}

export function forgetFocusAtZero(): void {
  held = null;
}
