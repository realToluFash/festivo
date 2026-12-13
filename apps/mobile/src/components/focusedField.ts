import { type RefObject, useEffect } from 'react';
import type { ViewInstance } from 'react-native';

let focused: ViewInstance | null = null;
let focusedTextTop = 0;
let owed: ViewInstance | null = null;
let arriving = false;
const watchers = new Set<() => void>();
let checking = false;
const checkWatchers = new Set<(field: ViewInstance, inView?: () => void, jump?: boolean) => void>();

/** The Field whose control has focus: its label, control and error, which a lift keeps in sight. */
export function focusedField(): ViewInstance | null {
  return focused;
}

/** How far into the focused field its typed text starts, under a label drawn inside the box; 0 where the label sits outside. */
export function focusedFieldTextTop(): number {
  return focusedTextTop;
}

/** The focused field's typed text has moved within it, its label rewrapping on a rotation or a text-size change. */
export function focusedTextMoved(field: ViewInstance | null, textTop: number): void {
  if (field != null && field === focused) focusedTextTop = textTop;
}

export function fieldFocused(field: ViewInstance | null, textTop = 0): void {
  focused = field;
  focusedTextTop = textTop;
  arriving = field != null && field === owed;
  if (arriving) owed = null;
  watchers.forEach((moved) => moved());
  arriving = false;
  if (checking && field != null) {
    checking = false;
    checkWatchers.forEach((checked) => checked(field));
  }
}

export function fieldLeft(field: ViewInstance | null): void {
  if (focused === field) focused = null;
}

/** Makes `field` a field the keys keep in sight: spread the handlers on its outer View, which its control's focus and blur bubble up to. */
export function useFocusedFieldWatch(field: RefObject<ViewInstance | null>) {
  useEffect(() => {
    const mounted = field.current;

    return () => fieldLeft(mounted);
  }, [field]);

  return {
    onFocus: () => fieldFocused(field.current),
    onBlur: () => fieldLeft(field.current),
    onLayout: () => fieldReshaped(field.current),
  };
}

/** A field that focuses itself as it opens, however late its data lets it mount: its focus arriving is the screen landing, not moving on (sc-80944). Returns how it stops being owed, unmounted before it came. */
export function focusOwed(field: ViewInstance | null): () => void {
  owed = field;

  return () => {
    if (owed === field) owed = null;
  };
}

const reshapes = new Set<() => void>();

/** A field has been laid out afresh or given its error; only the focused one counts: it grew as it was typed in, moved, or its error came. */
export function fieldReshaped(field: ViewInstance | null): void {
  if (field != null && field === focused) reshapes.forEach((reshaped) => reshaped());
}

/** Calls `reshaped` each time the focused field changes shape or place. Returns the unsubscribe. */
export function watchFocusedFieldReshaped(reshaped: () => void): () => void {
  reshapes.add(reshaped);

  return () => reshapes.delete(reshaped);
}

const listers = new Set<(box: ViewInstance, first: ViewInstance, fresh: boolean) => void>();

/** Suggestions have arrived under the focused field, `box` its box and `first` the first of them; `fresh` when none showed before (sc-123666). */
export function fieldListed(
  box: ViewInstance | null,
  first: ViewInstance | null,
  fresh: boolean,
): void {
  if (box != null && first != null && focused != null)
    listers.forEach((listed) => listed(box, first, fresh));
}

/** Calls `listed` each time suggestions arrive under the focused field. Returns the unsubscribe. */
export function watchFocusedFieldListed(
  listed: (box: ViewInstance, first: ViewInstance, fresh: boolean) => void,
): () => void {
  listers.add(listed);

  return () => listers.delete(listed);
}

const unlisters = new Set<() => void>();

/** The suggestions under the focused field have gone, as it is deleted back (sc-123666). */
export function fieldUnlisted(): void {
  if (focused != null) unlisters.forEach((unlisted) => unlisted());
}

/** Calls `unlisted` each time the suggestions under the focused field go. Returns the unsubscribe. */
export function watchFocusedFieldUnlisted(unlisted: () => void): () => void {
  unlisters.add(unlisted);

  return () => unlisters.delete(unlisted);
}

/** How long a tap on a suggestion picks nothing after a set arrives, or after the scroll bringing it comes to rest (sc-123666, decided 4 Dec). */
export const PICKS_HELD_MS = 500;
let picksHeldUntil = 0;

/** A set of suggestions arrived, or the scroll bringing one moved: a tap on a suggestion picks nothing for PICKS_HELD_MS from now. */
export function holdPicks(): void {
  picksHeldUntil = Date.now() + PICKS_HELD_MS;
}

export function picksHeld(): boolean {
  return Date.now() < picksHeldUntil;
}

const typers = new Set<() => void>();

/** A character was typed in the focused field, or one taken out. */
export function fieldTyped(): void {
  typers.forEach((typed) => typed());
}

/** Calls `typed` each time the focused field is typed in. Returns the unsubscribe. */
export function watchFocusedFieldTyped(typed: () => void): () => void {
  typers.add(typed);

  return () => typers.delete(typed);
}

/** Calls `moved` each time focus moves to a field, as the keys stay up. Returns the unsubscribe. */
export function watchFocusedField(moved: () => void): () => void {
  watchers.add(moved);

  return () => watchers.delete(moved);
}

/** A check is moving focus to a field: the Field it lands in is handed to each `watchCheckedField`. With `landed`, focus is already there and no focus event is coming; a picker, which takes none, passes its own `field`, and `inView` to hear when the scroll bringing it has landed. With `jump`, the scroll is made at once rather than glided, and `inView` is called as it is asked. */
export function fieldChecked(
  landed: boolean,
  field: ViewInstance | null = focused,
  inView?: () => void,
  jump = false,
): void {
  if (!landed) {
    checking = true;
    return;
  }
  if (field != null) checkWatchers.forEach((checked) => checked(field, inView, jump));
}

/** Calls `checked` with the Field a client check moved focus to (sc-20721), what to call once it is in view, when the check asks, and whether the scroll jumps. Returns the unsubscribe. */
export function watchCheckedField(
  checked: (field: ViewInstance, inView?: () => void, jump?: boolean) => void,
): () => void {
  checkWatchers.add(checked);

  return () => checkWatchers.delete(checked);
}

const takers = new Set<() => void>();

/** A control other than a field was taken: a picker opening from a tap, or a button or link taking keyboard focus (sc-41296). */
export function controlTaken(): void {
  takers.forEach((taken) => taken());
}

/** `controlTaken`, then the control's own focus handler. */
export function controlTakenThen(then: (() => void) | undefined): () => void {
  return () => {
    controlTaken();
    then?.();
  };
}

/** Calls `taken` each time a control other than a field is taken. Returns the unsubscribe. */
export function watchControlTaken(taken: () => void): () => void {
  takers.add(taken);

  return () => takers.delete(taken);
}

const pickerWatchers = new Set<() => void>();

/** A person opened a picker. Not `controlTaken`, which Android also sends with no tap, as a window arriving gives its first button focus. */
export function pickerOpened(): void {
  pickerWatchers.forEach((opened) => opened());
}

/** Calls `opened` each time a picker is opened. Returns the unsubscribe. */
export function watchPickerOpened(opened: () => void): () => void {
  pickerWatchers.add(opened);

  return () => pickerWatchers.delete(opened);
}

/** Calls `moved` as focus leaves the field the screen settled on, for another field or a control taken. Anything before `settled` is the screen landing, not moving on (sc-37519). */
export function watchMovedOn(moved: () => void): { settled(): void; stop(): void } {
  let landed: ViewInstance | null | undefined;
  const unwatchFocus = watchFocusedField(() => {
    if (arriving) landed = focused;
    else if (landed !== undefined && focused !== landed) moved();
  });
  const unwatchTaken = watchControlTaken(() => {
    if (landed !== undefined) moved();
  });

  return {
    settled: () => {
      landed = focused;
    },
    stop: () => {
      unwatchFocus();
      unwatchTaken();
    },
  };
}
