import {
  type ComponentProps,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useRef,
} from 'react';
import { View, type ViewInstance } from 'react-native';

import {
  focusedField,
  focusedFieldTextTop,
  watchFocusedField,
  watchFocusedFieldTyped,
} from './focusedField.ts';
import { keyboardTopNow, settledLift, watchKeyboardTop } from './keyboardWatch.ts';
import { fieldUnderToast, landingToastTop, watchLandingToastTop } from './landingToastTop.ts';
import { ScreenScroll, type ScreenScrollView } from './Screen.tsx';
import { watchTurn } from './turnWatch.ts';
import { type LiftFromTop, SETTLED_MS, shownEnd } from '../kit/keyboard.ts';
import { restAfterTurn } from '../kit/turn.ts';
import { tokens } from '../theme/tokens.ts';
import {
  type EventField,
  dockedHeight,
  fieldInFocus,
  focusedInView,
  offsetAboveSend,
  offsetKeepingStatus,
  type Placed,
  restingOffset,
} from '../kit/fieldsAboveSend.ts';

export interface EventFieldRefs {
  refusal: RefObject<ViewInstance | null>;
  name: RefObject<ViewInstance | null>;
  number: RefObject<ViewInstance | null>;
  /** "Signed out." above the tile, while it shows (sc-108230). */
  status?: RefObject<ViewInstance | null>;
}

function placed(view: ViewInstance | null, content: ViewInstance): Promise<Placed | null> {
  return new Promise((resolve) => {
    if (view == null) {
      resolve(null);
      return;
    }
    view.measureLayout(
      content,
      (_x, contentY, _w, height) => resolve({ contentY, height }),
      () => resolve(null),
    );
  });
}

function scrollFrame(host: ViewInstance): Promise<{ top: number; height: number }> {
  return new Promise((resolve) => {
    host.measureInWindow((_x, top, _w, height) => resolve({ top, height }));
  });
}

/** The scroll view's height in sight above the keys, a docked foot and the landing toast (sc-37983). */
function roomInSight(keys: number, frame: { top: number; height: number }): number {
  const shown = Math.min(
    shownEnd(keys, { y: frame.top, height: frame.height }),
    landingToastTop() ?? Infinity,
  );

  return shown - frame.top;
}

/** The offset the event step's fields ask for with the keys up, as if the scroll sat at `from`. */
async function measure(
  scroll: ScreenScrollView,
  refs: EventFieldRefs,
  last: RefObject<EventField>,
  from: number,
): Promise<LiftFromTop> {
  const view = scroll.ref.current;
  const content = view?.getInnerViewRef();
  const host = view?.getNativeScrollRef();
  if (content == null || host == null) return null;

  const [refusal, name, number, focus, frame, status] = await Promise.all([
    placed(refs.refusal.current, content),
    placed(refs.name.current, content),
    placed(refs.number.current, content),
    placed(focusedField(), content),
    scrollFrame(host),
    placed(refs.status?.current ?? null, content),
  ]);
  if (name == null || number == null) return null;
  // The Country code list takes no input focus: coming back from it, the row it sits in keeps it.
  const dockHeight = dockedHeight({ refusal, name, number }, focus, last.current);
  last.current = fieldInFocus({ name, number }, focus, last.current);
  fieldUnderToast(focus == null ? null : { top: frame.top, height: focus.height });
  const fields = {
    refusal,
    name,
    number,
    focus: last.current,
    input: focus,
    textTop: focusedFieldTextTop(),
  };
  // The dock rule is given the focused field's block, label and line included, never the kept tier: the tier is chosen in the frame this measure ran in, which an undocked Send code stretches to the keys, so reporting it would keep Send code undocked where the field alone fits above a docked one (AC bullet 3). It is reported before any bail-out below and whether or not a field holds the focus right now (the field kept from the last measure stands in), so the dock hears what the field needs however the keys or the focus arrived (sc-97734).
  scroll.focusedGroup.forEach((needs) => needs(dockHeight));
  const keys = keyboardTopNow(scroll.origin.current);
  if (keys == null || scroll.answeringNow()) return null;

  const room = roomInSight(keys, frame);
  const y = offsetAboveSend({ ...fields, room, offset: from, margin: tokens.spaceLg });
  if (status == null) return y ?? 'stays';

  // Just signed out, the status and the focused field come before keeping both fields together (ux #108226).
  const kept = offsetKeepingStatus({
    offset: y ?? from,
    status: status.contentY,
    field: focusedInView(fields, room, tokens.spaceLg),
    room,
    margin: tokens.spaceLg,
  });

  return kept === from ? 'stays' : kept;
}

/** Where a status at the step's top and the focused field ask the scroll to rest with the keys up, or null where it already does. */
async function statusLift(
  scroll: ScreenScrollView,
  status: RefObject<ViewInstance | null>,
): Promise<number | null> {
  const view = scroll.ref.current;
  const content = view?.getInnerViewRef();
  const host = view?.getNativeScrollRef();
  if (content == null || host == null) return null;

  const [line, focus, frame] = await Promise.all([
    placed(status.current, content),
    placed(focusedField(), content),
    scrollFrame(host),
  ]);
  const keys = keyboardTopNow(scroll.origin.current);
  if (line == null || focus == null || keys == null || scroll.answeringNow()) return null;

  const from = scroll.offset.current;
  const y = offsetKeepingStatus({
    offset: from,
    status: line.contentY,
    field: focus,
    room: roomInSight(keys, frame),
    margin: tokens.spaceLg,
  });

  return y === from ? null : y;
}

/** On a step with no lift group of its own, keeps a status at its top in sight with the focused field once the keys settle: the keys' own scroll to the field never runs it under the top bar where both fit, and where they do not, it shows only the field's whole box (ux #108226). */
export function useStatusInView(status: RefObject<ViewInstance | null>, on: boolean): void {
  const scroll = useContext(ScreenScroll);

  useEffect(() => {
    if (scroll == null || !on) return undefined;
    const { lift, cancel } = settledLift(() => {
      void statusLift(scroll, status).then((y) => {
        if (y != null) scroll.ref.current?.scrollTo({ y, animated: true });
      });
    });
    const unwatchKeys = watchKeyboardTop(() => scroll.origin.current, lift);
    const unwatchFocus = watchFocusedField(lift);
    scroll.resized.add(lift);

    return () => {
      cancel();
      unwatchKeys();
      unwatchFocus();
      scroll.resized.delete(lift);
    };
  }, [scroll, status, on]);
}

/** `useAboveKeyboard` (`Screen.tsx`) with a different kept rule, for the door code's event step: with the keys up, Your name and the number row both above Send code whenever they fit, a showing refusal with them, else the focused field (sc-97734). The focused field's block, label and line included, goes to the step's dock rule through `focusedGroup`, so Send code stays docked wherever that field fits above it and follows the fields in the scroll where it does not, as sc-7099 has every step do; the two fields are kept together only inside the room the dock leaves. */
function useFieldsAboveSend(refs: EventFieldRefs): () => void {
  const scroll = useContext(ScreenScroll);
  const last = useRef<EventField>('name');
  const again = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (scroll == null) return undefined;
    // From the top, as `scroll.offset` may lag.
    const restFromTop = async () => {
      const y = restingOffset(await measure(scroll, refs, last, 0));
      if (y != null) scroll.ref.current?.scrollTo({ y, animated: true });

      return y != null;
    };
    const turn = restAfterTurn(restFromTop);
    const unwatchTurn = watchTurn(turn.turned);
    const { lift: liftNow, cancel } = settledLift(() => {
      void measure(scroll, refs, last, scroll.offset.current).then((y) => {
        if (typeof y === 'number') scroll.ref.current?.scrollTo({ y, animated: true });
      });
    });
    const lift = () => {
      liftNow();
      turn.moved();
    };
    const unwatchKeys = watchKeyboardTop(() => scroll.origin.current, lift);
    // SETTLED_MS must outlast `settledLift`'s second pass.
    let resting: ReturnType<typeof setTimeout> | undefined;
    const restSettled = () => {
      clearTimeout(resting);
      resting = setTimeout(() => void restFromTop(), SETTLED_MS);
    };
    // The keys' own scroll to a tapped field goes unreported, so a Return from an empty Your name measured from the offset last heard left Mobile number under the keys (sc-154140, qa8 #159733).
    const unwatchFocus = watchFocusedField(() => {
      lift();
      restSettled();
    });
    const unwatchToast = watchLandingToastTop(lift);
    const fromTop = (done: (lift: LiftFromTop) => void) => {
      void measure(scroll, refs, last, 0).then(done);
    };
    again.current = lift;
    const unwatchTyped = watchFocusedFieldTyped(restSettled);
    scroll.resized.add(lift);
    scroll.lifts.add(fromTop);
    scroll.checkedLifts.add(lift);

    return () => {
      cancel();
      turn.cancel();
      unwatchTurn();
      unwatchKeys();
      unwatchFocus();
      unwatchToast();
      unwatchTyped();
      clearTimeout(resting);
      scroll.resized.delete(lift);
      scroll.lifts.delete(fromTop);
      scroll.checkedLifts.delete(lift);
    };
  }, [scroll, refs]);

  return () => again.current();
}

/** The event step's refusal and fields, inside the step's scroll, lifted again as a line under a field comes or goes. */
export function FieldsAboveSend({
  refs,
  style,
  children,
}: {
  refs: EventFieldRefs;
  style: ComponentProps<typeof View>['style'];
  children: ReactNode;
}) {
  const lift = useFieldsAboveSend(refs);

  return (
    <View style={style} onLayout={lift}>
      {children}
    </View>
  );
}
