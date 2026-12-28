// One lift per platform; both at once is the double lift. iOS never moves the window, so
// the scroll view adjusts its insets. Android is edge to edge here, so the window does not
// resize either, and the screen pads its content by as much as the keys cover.
export interface KeyboardLift {
  avoid: 'padding' | null;
  adjustScrollInsets: boolean;
}

export function keyboardLift(os: string): KeyboardLift {
  if (os === 'ios') return { avoid: null, adjustScrollInsets: true };
  if (os === 'android') return { avoid: 'padding', adjustScrollInsets: false };

  return { avoid: null, adjustScrollInsets: false };
}

export interface Rect {
  y: number;
  height: number;
}

/** Only an iPhone's step is lifted by the avoiding view, which never hears of keys already up as a step opens. Android's and an iPad's, a sheet or full screen, pad by what the keys cover of the measured page (sc-82164). */
export function stepAvoidsKeys(os: string, phone: boolean): boolean {
  return phone && os === 'ios';
}

/** How far under the status bar UIKit pins an iPad's sheet too tall to clear the keys: 14pt on iPadOS 26, taken a little lower so the foot never runs under; 44pt on iPadOS 27, as qa8 measured it (sc-155979). */
export function sheetPinnedBelowTop(os: string, osVersion: string | number): number {
  return os === 'ios' && Number.parseInt(String(osVersion), 10) >= 27 ? 44 : 16;
}

/** Where the scroll view's visible area ends: at the keys, or above them where a bar docked on the keys ends it. */
export function shownEnd(keyboardTop: number, scrollView: Rect): number {
  return Math.min(keyboardTop, scrollView.y + scrollView.height);
}

/** The height of the scroll view left in sight: down to the keys while they are up. */
export function shownAboveKeys(keyboardTop: number | null, scrollView: Rect): number {
  return keyboardTop == null
    ? scrollView.height
    : Math.max(0, shownEnd(keyboardTop, scrollView) - scrollView.y);
}

/** The shortest on-screen keys: an iPhone's on its side are some 160pt, and the bar iOS 26 floats over a hardware keyboard, or an iPad's keys hidden to their bar, well under half that. */
export const ON_SCREEN_KEYS_MIN = 120;

/** Whether keys reported at `frame` are on-screen keys, not only a bar over a hardware keyboard: a bar runs no keys-up rule (sc-121298). */
export function keysOnScreen(
  frame: { screenY: number; height: number },
  screenHeight: number,
): boolean {
  return keysReach(frame, screenHeight) >= ON_SCREEN_KEYS_MIN;
}

/** How far up from the screen's foot keys reported at `frame` reach: on-screen keys, a bar over a hardware keyboard, or 0 with nothing on screen. */
export function keysReach(
  frame: { screenY: number; height: number },
  screenHeight: number,
): number {
  return Math.max(0, Math.min(frame.height, screenHeight - frame.screenY));
}

/** How far up from the screen's foot a bar over a hardware keyboard reaches, from the keys' end frame on any event, a hide too: iOS says the keys hide as they go down to the bar it floats with Go, and only the frame says the bar stays (sc-121298). 0 for on-screen keys, or nothing on screen. */
export function barOver(frame: { screenY: number; height: number }, screenHeight: number): number {
  const reach = keysReach(frame, screenHeight);

  return reach < ON_SCREEN_KEYS_MIN ? reach : 0;
}

/** The higher of the keys' top in the window and the top of iOS's bar over a hardware keyboard: after a refusal iOS can last report the keys hidden, or at the screen's foot, while the bar stays (sc-121298). Null with neither. */
export function keysOrBarTop(
  keysTop: number | null,
  bar: number,
  screenHeight: number,
  origin: number,
): number | null {
  if (bar <= 0) return keysTop;
  const barTop = keyboardInWindow(screenHeight - bar, origin);

  return keysTop == null ? barTop : Math.min(keysTop, barTop);
}

export interface StepFootKeys {
  /** The step pads by what the keys cover of the measured page, and no avoiding view lifts it. */
  measured: boolean;
  keysOnScreen: boolean;
  barOver: number;
  keysUp: boolean;
  inSheet: boolean;
  safeBottom: number;
  /** The gap between the foot and the keys, or the bar. */
  gap: number;
  /** The least the foot sits off the screen's edge. */
  edge: number;
}

export interface StepFoot {
  bottom: number;
  /** Whether the avoiding view lifts the step. */
  avoids: boolean;
}

/** The step's foot padding, and whether its avoiding view runs: over iOS's bar the foot rests on the bar and the avoiding view stays off, as it hears the keys going down to the bar as a hide (sc-121298). */
export function stepFoot(keys: StepFootKeys): StepFoot {
  const overBar = keys.measured || keys.keysOnScreen ? 0 : keys.barOver;
  const bottom =
    overBar > 0
      ? overBar + keys.gap
      : keys.keysUp || keys.inSheet
        ? keys.gap
        : Math.max(keys.safeBottom, keys.edge);

  return { bottom, avoids: !keys.measured && overBar === 0 };
}

export interface DockRoom {
  /** The height between the scroll view's top and the keyboard. */
  room: number;
  field: number;
  bar: number;
  margin: number;
}

/** Whether a bar may dock on the keys: only when the field it saves, and its margins, still fit above it (sc-7099). */
export function barFits({ room, field, bar, margin }: DockRoom): boolean {
  return field + 2 * margin + bar <= room;
}

export interface DockSizes {
  shown: number;
  foot: number;
  field: number;
  group: number;
}

/** Whether the bar leaves the keys for the page: with the keys up, when the focused input or its group would not fit above it. */
export function dockInline({
  keysUp,
  hasFoot,
  sizes,
  inline,
  margin,
}: {
  keysUp: boolean;
  hasFoot: boolean;
  sizes: DockSizes;
  inline: boolean;
  margin: number;
}): boolean {
  const field = Math.max(sizes.field, sizes.group);

  return (
    hasFoot &&
    keysUp &&
    field > 0 &&
    !barFits({
      room: sizes.shown + (inline ? 0 : sizes.foot),
      field,
      bar: sizes.foot,
      margin,
    })
  );
}

export interface ScrollInsets {
  automaticallyAdjustKeyboardInsets: boolean;
  contentInset: { bottom: number } | undefined;
}

// A docked bar ends the frame above the keys, but iOS set the scroll view's bottom inset to the
// keys' whole overlap as they rose and keeps it. Only a change of contentInset resets it, and a
// zero one is no change, so the docked inset is a hairline.
export const DOCKED_INSET = { bottom: 0.5 };

/** While a bar is docked the frame clears the keys, so the scroll view must not inset for them too. */
export function scrollInsets(lift: KeyboardLift, docked: boolean): ScrollInsets {
  return docked
    ? { automaticallyAdjustKeyboardInsets: false, contentInset: DOCKED_INSET }
    : { automaticallyAdjustKeyboardInsets: lift.adjustScrollInsets, contentInset: undefined };
}

/** Whether the keyboard covers any of a group, or its margin, in window coordinates. */
export function coveredBy(keyboardTop: number, group: Rect, margin: number): boolean {
  return group.y + group.height + margin > keyboardTop;
}

export interface LiftCheck {
  /** Where the scroll view's visible area ends, in the window. */
  shown: number;
  /** The group in the window. */
  group: Rect;
  /** The focused field's top in the window. */
  focusTop?: number | undefined;
  /** The scroll view's top in the window. */
  scrollTop: number;
  margin: number;
}

/** Whether a group must lift: the keys cover it, or the focused field has gone under the scroll view's top (sc-11978). */
export function liftNeeded({ shown, group, focusTop, scrollTop, margin }: LiftCheck): boolean {
  return coveredBy(shown, group, margin) || (focusTop != null && focusTop < scrollTop);
}

/** The height a group needs above a docked bar, from the focused field's top to the group's end, or null when focus is outside it; both tops inside the scroll content. */
export function heightFromFocus(
  group: { contentY: number; height: number },
  focusY: number,
): number | null {
  const end = group.contentY + group.height;

  return focusY >= group.contentY && focusY < end ? end - focusY : null;
}

export interface GroupInScroll {
  /** The scroll view's top in the window. */
  scrollTop: number;
  /** The group's top inside the scroll content. */
  contentY: number;
  /** The scroll offset the native scroll view last reported. */
  offset: number;
}

/** The group's top in the window, from where it sits in a scrolled view. */
export function groupInWindow({ scrollTop, contentY, offset }: GroupInScroll): number {
  return scrollTop + contentY - offset;
}

/** The keyboard's top in measureInWindow's frame, which on Android can start below the status bar. */
export function keyboardInWindow(screenY: number, origin: number): number {
  return screenY + origin;
}

/** How much of a scroll view's foot the first of `tops` to reach into it hides: a composer's top edge, the keyboard's (null while down). */
export function hiddenAtFoot(scrollView: Rect, tops: readonly (number | null)[]): number {
  const reached = tops.filter((top): top is number => top != null);
  const end = reached.length === 0 ? null : Math.min(...reached);

  return scrollView.height - shownAboveKeys(end, scrollView);
}

/** A view's distance from the window's bottom that keeps it `gap` above the keys while they are up, and never lower than `rest`. */
export function bottomOverKeys(
  rest: number,
  windowHeight: number,
  keyboardTop: number | null,
  gap: number,
): number {
  return keyboardTop == null ? rest : Math.max(rest, windowHeight - keyboardTop + gap);
}

/** How much of a view, measured in the window, the keyboard covers from its bottom up. */
export function keysOver(view: Rect, keyboardTop: number | null): number {
  return keyboardTop == null ? 0 : Math.max(0, view.y + view.height - keyboardTop);
}

export interface Lift {
  /** The group's top inside the scroll content. */
  contentY: number;
  height: number;
  /** The scroll view's top in the window. */
  scrollTop: number;
  /** The keyboard's top in the window. */
  keyboardTop: number;
  margin: number;
  /** The focused field's top inside the scroll content; it caps the lift only when it sits above the group. */
  focusY?: number | undefined;
}

/** The scroll offset that rests a group's bottom `margin` above the keyboard, its top and the focused field's never above the scroll view's. */
export function offsetAboveKeyboard({
  contentY,
  height,
  scrollTop,
  keyboardTop,
  margin,
  focusY = contentY,
}: Lift): number {
  const bottomAboveKeys = contentY + height + margin - (keyboardTop - scrollTop);

  return Math.max(0, Math.min(bottomAboveKeys, Math.min(contentY, focusY) - margin));
}

/** A group under the focused field may only take the scroll back up to that field, never further down: the title above the field outranks the rest of the form, and only the field outranks the title (sc-35488). */
export function liftUnderFocus(
  lift: number,
  { contentY, offset, focusY }: { contentY: number; offset: number; focusY?: number | undefined },
): number | 'stays' {
  if (focusY == null || focusY >= contentY) return lift;

  return lift < offset ? lift : 'stays';
}

/** A lift group's answer from the scroll's top: the offset it needs, `'stays'` when it needs none, or null when it cannot be measured now. */
export type LiftFromTop = number | 'stays' | null;

/** The lower offset a settle brings the scroll to, the most any group needs; null to leave it, when there is no group, a group cannot be measured, or none needs less than `offset` (sc-35488). */
export function settleLifts(lifts: readonly LiftFromTop[], offset: number): number | null {
  if (lifts.length === 0 || lifts.some((lift) => lift == null)) return null;
  const y = Math.max(0, ...lifts.filter((lift) => typeof lift === 'number'));

  return y < offset ? y : null;
}

export interface InScroll {
  /** The view's top inside the scroll content. */
  contentY: number;
  height: number;
  /** The scroll offset the native scroll view last reported. */
  offset: number;
  /** The scroll view's own height. */
  shown: number;
  margin: number;
}

/** The scroll offset that brings a view wholly into sight, `margin` clear of the edge it came from; null when it is already there. */
export function offsetIntoView({
  contentY,
  height,
  offset,
  shown,
  margin,
}: InScroll): number | null {
  if (contentY >= offset && contentY + height <= offset + shown) return null;
  if (contentY < offset) return Math.max(0, contentY - margin);

  return Math.max(0, Math.min(contentY + height + margin - shown, contentY - margin));
}

/** As offsetIntoView, its margins narrowed to what the sight has left, so a field that fits keeps its label in sight; only a view taller than the sight shows its foot, where a field typed in grows and its error comes; null when the foot is already in sight. */
export function offsetShowingFoot(at: InScroll): number | null {
  const { contentY, height, offset, shown, margin } = at;
  if (height <= shown)
    return offsetIntoView({ ...at, margin: Math.min(margin, (shown - height) / 2) });

  const foot = contentY + height + margin;
  if (foot >= offset && foot <= offset + shown) return null;

  return Math.max(0, foot - shown);
}

export interface ListUnderField {
  /** The field's top inside the scroll content, its label's. */
  fieldY: number;
  /** The top of the field's box, under its label. */
  boxY: number;
  /** The first suggestion's top and foot inside the scroll content. */
  firstY: number;
  firstFoot: number;
  offset: number;
  shown: number;
  margin: number;
}

/** The scroll offset that rests a field at the top of the sight with the suggestions arrived under it following down to its foot. A sight too short for both gives up the margins first, then the label, keeping the box and the first suggestion whole, and only then the box. A set that only replaces one already shown moves nothing while its first suggestion is wholly in sight (sc-123666). Null when it stays put. */
export function offsetShowingList(at: ListUnderField, fresh: boolean): number | null {
  const { fieldY, boxY, firstY, firstFoot, offset, shown, margin } = at;
  if (!fresh && firstY >= offset && firstFoot <= offset + shown) return null;
  const whole = firstFoot - fieldY;
  const to =
    whole + 2 * margin <= shown
      ? fieldY - margin
      : whole <= shown
        ? fieldY - (shown - whole) / 2
        : firstFoot - boxY <= shown
          ? Math.min(boxY, firstFoot + margin - shown)
          : firstFoot + margin - shown;
  const rest = Math.max(0, to);

  return Math.abs(rest - offset) < 1 ? null : rest;
}

/** Whether no part of a view is in sight. TalkBack's focus rests on a view partly in sight, and a scroll under it moves that focus on (sc-18588). */
export function outOfSight({ contentY, height, offset, shown }: Omit<InScroll, 'margin'>): boolean {
  return contentY + height <= offset || contentY >= offset + shown;
}

/** How far a pass brings a view into sight: `wholly`, or only back into sight once it has wholly left it. */
export type IntoView = 'wholly' | 'outOfSight';

/** The scroll offset a pass brings a view to, as offsetIntoView, except that an `outOfSight` pass leaves a view with any part in sight where it is, under TalkBack's focus (sc-18588); null when it stays put. */
export function settledOffset(at: InScroll, when: IntoView): number | null {
  if (when === 'outOfSight' && !outOfSight(at)) return null;

  return offsetIntoView(at);
}

/** Where a view sits inside the scroll content. */
export interface InContent {
  contentY: number;
  height: number;
}

/** As settledOffset, except that a scroll back up stops where `kept`, the control TalkBack's focus is on, still shows wholly, when the view shows there at all: a scroll that carries the control out of sight is one TalkBack reads as a manual scroll away from its focus, which it moves on to a neighbour (sc-18588). */
export function settledOffsetKeeping(
  at: InScroll,
  when: IntoView,
  kept: InContent | null,
): number | null {
  const to = settledOffset(at, when);
  if (to == null || kept == null || to >= at.offset) return to;

  const keeping = Math.max(to, kept.contentY + kept.height - at.shown);

  return outOfSight({ ...at, offset: keeping }) ? to : keeping;
}

/** Where the focused field sits inside the scroll content, as the last part of its group. */
export interface Focused {
  contentY: number;
  height: number;
}

/** As offsetAboveKeyboard while the group fits; when it does not, the field wins and the group's top goes. */
export function offsetToFocus(group: Lift, field: Focused): number {
  const room = group.keyboardTop - group.scrollTop;

  return offsetAboveKeyboard(
    group.height + 2 * group.margin <= room ? group : { ...group, ...field },
  );
}

export interface ListRoom {
  /** The height between the scroll view's top and the keyboard, less a margin at each end. */
  room: number;
  /** The height of everything in the group but the list. */
  rest: number;
  /** The list's height at one whole row. */
  oneRow: number;
  /** The list's height with the keyboard down. */
  most: number;
}

/** The tallest a list may grow so its group fits above the keyboard, never under one whole row. */
export function listRoom({ room, rest, oneRow, most }: ListRoom): number {
  return Math.max(oneRow, Math.min(most, room - rest));
}

export interface NotesGiveWay {
  /** The height above the keys, or null while they are down. */
  room: number | null;
  /** The step's height as laid out. */
  step: number;
  /** The notes' last height, with the gap before them. */
  notes: number;
  /** Whether the step was laid out with its notes away. */
  away: boolean;
}

/** Whether a step's notes give way: while the keys are up and the step, notes added back, would not fit above them (sc-28122). */
export function notesGiveWay({ room, step, notes, away }: NotesGiveWay): boolean {
  return room != null && step + (away ? notes : 0) > room;
}

/** Whether a field focused as its screen opens waits for the screen to arrive. Android raises keys asked for mid-slide, and the form lifted then is measured where it is passing, a title too high (sc-35488). */
export function focusWaitsForArrival(os: string): boolean {
  return os === 'android';
}

export interface Turned {
  phone: boolean;
  width: number;
  height: number;
}

export function phoneOnItsSide({ phone, width, height }: Turned): boolean {
  return phone && width > height;
}

/** Whether a list's search sits beside its title: a phone on its side, either OS, leaves little more than a row above the keys (sc-10118, sc-35256). */
export function searchBesideTitle(screen: Turned): boolean {
  return phoneOnItsSide(screen);
}

/** On an Android phone this tall or shorter, in dp, the keys leave no room for the help line and back row (sc-3132). */
export const SHORT_ANDROID_HEIGHT = 700;

export interface Typing {
  os: string;
  phone: boolean;
  /** The window's height, in dp. */
  height: number;
  keysUp: boolean;
}

/** Whether a card gives up its help line and the header its back row while the keys are up. */
export function shortWhileTyping({ os, phone, height, keysUp }: Typing): boolean {
  return os === 'android' && phone && keysUp && height <= SHORT_ANDROID_HEIGHT;
}

/** The keyboard as a close puts it down: whether it is up, what hides it, and its hidden event. */
export interface Keys {
  up(): boolean;
  hide(): void;
  onHidden(hidden: () => void): () => void;
}

/** Hides `keys` and calls `then` once they have stayed down `settledMs`. Gboard swapping a password's keys for the ones a button gets says they went down and came back up, and a hide asked in that swap is lost, so each hidden event starts the settle again and keys up at its end are hidden once more. Keys already down at the call may be in that swap too, so they wait the same settle (sc-18588). Returns what cancels the call still to come. */
export function keysDownThen(keys: Keys, then: () => void, settledMs: number): () => void {
  let asked = 0;
  let settle: ReturnType<typeof setTimeout> | undefined;
  const unwatch = keys.onHidden(wait);
  ask();

  function ask(): void {
    asked += 1;
    keys.hide();
    // Keys that never say they went down do not hold the close for ever.
    wait();
  }

  function wait(): void {
    clearTimeout(settle);
    settle = setTimeout(landed, settledMs);
  }

  function landed(): void {
    if (keys.up() && asked < 2) return ask();
    unwatch();
    then();
  }

  return () => {
    unwatch();
    clearTimeout(settle);
  };
}

/** The window an answer holds the scroll for: `answering(true)`, `bring` now and once `settledMs` has passed, as content that shrinks around a notice mounting can stop the first scroll short (sc-9382), then `answering(false)` once two settles have passed. Returns what ends it sooner, which says false once only (sc-25897). */
export function settledAnswer(
  bring: () => void,
  settledMs: number,
  answering: (on: boolean) => void = () => {},
): () => void {
  let ended = false;
  answering(true);
  bring();
  const settled = setTimeout(bring, settledMs);
  const done = setTimeout(end, 2 * settledMs);

  function end(): void {
    if (ended) return;
    ended = true;
    clearTimeout(settled);
    clearTimeout(done);
    answering(false);
  }

  return end;
}

// VoiceOver drops a focus asked for while a sheet is still sliding away, and the scroll has to land first.
export const SETTLED_MS = 500;

export interface AskKeys<Field> {
  /** The field holding input focus, if any. */
  focused: () => Field | null;
  up: () => boolean;
  putDown: () => void;
  raise: (field: Field) => void;
  /** Android only: makes the field take no focus while the ask is open, as out of touch mode a field that lets go of focus is handed it straight back (sc-117893). Returns what lets it take focus again. */
  inert?: ((field: Field) => () => void) | undefined;
  /** Android only: gives focus back to a field whose keys were down as the ask opened, leaving them down (sc-123319). */
  focusKeysDown?: ((field: Field) => void) | undefined;
  /** Android only: look again every `everyMs`, `times` times, as the field can lose focus after a raise, even after an earlier look found it held. `later` starts the wait and returns what cancels it, as `onShown` does for its listening. */
  retry?:
    | undefined
    | {
        everyMs: number;
        times: number;
        later: (run: () => void, afterMs: number) => () => void;
        onShown: (shown: () => void) => () => void;
        mounted: (field: Field) => boolean;
      };
}

export const ANDROID_RAISE_LOOK_MS = 350;
export const ANDROID_RAISE_LOOKS = 6;

let endWatch: (() => void) | null = null;

/** Ends the looks that follow the last Keep editing. Whatever puts the keys away or takes focus off a field on purpose calls it first, as a look cannot tell that from the focus Android loses. */
export function endRaiseWatch(): void {
  endWatch?.();
  endWatch = null;
}

/** Raises the keys on `field`, the first time by `first` where it is given, then again while no field has focus, or `field` has it and its keys never came up. Another field taking focus ends it, as does `field` leaving the screen, or keys that came up and went down under it, which the person put away. */
export function raiseAndWatch<Field>(
  keys: Pick<AskKeys<Field>, 'focused' | 'up' | 'raise' | 'retry'>,
  field: Field,
  first: () => void = () => keys.raise(field),
): void {
  endRaiseWatch();
  const retry = keys.retry;
  if (retry == null) {
    first();

    return;
  }
  let left = retry.times;
  let cameUp = false;
  let cancelLook = () => {};
  const unwatchShown = retry.onShown(() => {
    cameUp = true;
  });
  const end = () => {
    cancelLook();
    unwatchShown();
  };
  const raise = () => {
    cameUp = false;
    keys.raise(field);
  };
  const lookLater = () => {
    cancelLook = retry.later(look, retry.everyMs);
  };
  const look = () => {
    if (!retry.mounted(field)) return endRaiseWatch();
    const holder = keys.focused();
    if (holder != null && holder !== field) return endRaiseWatch();
    const up = keys.up();
    if (holder === field && cameUp && !up) return endRaiseWatch();
    if (holder === field && up) cameUp = true;
    else if (holder == null || !up) raise();
    left -= 1;
    if (left === 0) return endRaiseWatch();
    lookLater();
  };
  endWatch = end;
  first();
  lookLater();
}

/** An ask opening over a form: the focused field is made inert where `inert` is given, keys up or not, as Android leaves a field focused after Back puts its keys away (sc-117893), and keys that were up go down so the whole ask is in view. Returns what the ask calls as it closes: it lets the field take focus again and, when the ask was `kept` over keys that were up, brings them back on that field. Keys that were down stay down, and where `focusKeysDown` is given a kept ask hands the field its focus back under them (sc-123319). A watch still running from an earlier Keep editing ends as the next ask opens, so it cannot raise the keys over it. */
export function holdKeysForAsk<Field>(keys: AskKeys<Field>): (kept: boolean) => Field | null {
  endRaiseWatch();
  const up = keys.up();
  const field = keys.focused();
  if (field == null || (!up && keys.inert == null)) return () => null;
  const release = keys.inert?.(field) ?? (() => {});
  if (!up) {
    return (kept) => {
      release();
      if (!kept || keys.focusKeysDown == null) return null;
      keys.focusKeysDown(field);

      return field;
    };
  }
  keys.putDown();

  return (kept) => {
    release();
    if (!kept) return null;
    raiseAndWatch(keys, field);

    return field;
  };
}
