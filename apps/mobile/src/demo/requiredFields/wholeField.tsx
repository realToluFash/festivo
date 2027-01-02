import {
  type ReactNode,
  type RefObject,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Keyboard, type StyleProp, View, type ViewInstance, type ViewStyle } from 'react-native';

import {
  fieldFocused,
  fieldLeft,
  fieldReshaped,
  focusedField,
  useFocusedFieldWatch,
} from '../../components/focusedField.ts';
import { keyboardTopNow } from '../../components/keyboardWatch.ts';
import { ScreenScroll, type ScreenScrollView, bothRefs } from '../../components/Screen.tsx';
import { type InContent, shownAboveKeys } from '../../kit/keyboard.ts';
import { tokens } from '../../theme/tokens.ts';
import { restsAfterRefusal } from './formErrorRules.ts';

interface FieldAround {
  view: RefObject<ViewInstance | null>;
  /** Called as the whole field changes shape: its error came or went. */
  laid: Set<() => void>;
}

const Around = createContext<FieldAround | null>(null);

/** The whole field, label to error, which a refusal brings into view (sc-190501): the product's field takes no ref, so the demo measures this. */
export function Shown({
  shown,
  style,
  children,
}: {
  shown?: RefObject<ViewInstance | null> | ((view: ViewInstance | null) => void) | undefined;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const view = useRef<ViewInstance>(null);
  const [laid] = useState(() => new Set<() => void>());
  const around = useMemo(() => ({ view, laid }), [laid]);

  return (
    <View
      ref={bothRefs(view, shown)}
      collapsable={false}
      style={style}
      onLayout={() => laid.forEach((changed) => changed())}
    >
      <Around.Provider value={around}>{children}</Around.Provider>
    </View>
  );
}

/** The box typed in: the keys keep its whole field in sight, label to error, where the room above them holds it, else the box alone. */
export function TypedBox({ children }: { children: ReactNode }) {
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);
  const around = useContext(Around);
  const scroll = useContext(ScreenScroll);
  const typing = useRef(false);

  useEffect(() => {
    const whole = around?.view.current ?? null;
    const choose = () => {
      keepWhatFits(scroll, whole, box.current, typing);
    };
    const reshaped = () => {
      choose();
      fieldReshaped(whole);
    };
    const keys = [
      Keyboard.addListener('keyboardDidShow', choose),
      Keyboard.addListener('keyboardDidHide', choose),
    ];
    around?.laid.add(reshaped);
    scroll?.resized.add(choose);

    return () => {
      keys.forEach((key) => key.remove());
      around?.laid.delete(reshaped);
      scroll?.resized.delete(choose);
      fieldLeft(whole);
    };
  }, [around, scroll]);

  return (
    <View
      ref={box}
      {...watch}
      onFocus={(event) => {
        event.stopPropagation();
        typing.current = true;
        const whole = around?.view.current ?? box.current;
        keepWhatFits(scroll, whole, box.current, typing);
        if (focusedField() !== whole && focusedField() !== box.current) fieldFocused(whole);
      }}
      onBlur={(event) => {
        event.stopPropagation();
        typing.current = false;
        fieldLeft(around?.view.current ?? null);
        watch.onBlur();
      }}
    >
      {children}
    </View>
  );
}

/** Hands the keys' lift the whole field where it fits the sight above them, else its box, and tells the page how tall the whole field is. */
function keepWhatFits(
  scroll: ScreenScrollView | null,
  whole: ViewInstance | null,
  box: ViewInstance | null,
  typing: RefObject<boolean>,
): void {
  const view = scroll?.ref.current;
  const content = view?.getInnerViewRef();
  const host = view?.getNativeScrollRef();
  if (scroll == null || content == null || host == null || whole == null) return;
  whole.measureLayout(
    content,
    (_x, _y, _w, field) =>
      host.measureInWindow((_sx, y, _sw, height) => {
        const shown = shownAboveKeys(keyboardTopNow(scroll.origin.current), { y, height });
        const kept = field <= shown ? whole : box;
        if (!typing.current) return;
        scroll.focusedGroup.forEach((needs) => needs(field));
        if (kept !== focusedField()) fieldFocused(kept);
      }),
    () => {},
  );
}

export interface Refusal {
  shown: RefObject<ViewInstance | null>;
  /** Shown with the field where both fit: the summary at the form's top. */
  summary: RefObject<ViewInstance | null>;
  /** The keys are going down, so the sight is measured only once they have: measured sooner, a field they cover would scroll when it need not. */
  closing?: boolean;
  /** How much of the sight's foot is faded out while the keys are down: what lies there is not in sight. */
  faded?: number;
  settled: () => void;
}

/** How long a refusal keeps bringing its field back: past the keys closing or opening, and the error line growing the field. */
const FOLLOW_MS = 900;
const SETTLE_MS = 450;

/** Brings a refused field into sight above the keys, measured again once they have finished closing or opening. Each pass reckons from where the form sat as it was pressed, since an earlier pass, or the screen's own for the focused field, may have moved it (sc-190501). */
export function BringRefused({ refusal }: { refusal: Refusal | null }) {
  const scroll = useContext(ScreenScroll);

  useEffect(() => {
    if (refusal == null || scroll == null) return;
    const from = scroll.offset.current;
    const bring = () => bringRefused(scroll, refusal, from);
    const keys = [
      Keyboard.addListener('keyboardDidHide', bring),
      Keyboard.addListener('keyboardDidShow', bring),
    ];
    const first = refusal.closing === true ? null : requestAnimationFrame(bring);
    const stop = () => {
      keys.forEach((key) => key.remove());
      scroll.resized.delete(again);
    };
    let told = false;
    const settle = () =>
      setTimeout(() => {
        bring();
        if (!told) refusal.settled();
        told = true;
      }, SETTLE_MS);
    let settled = settle();
    let done = setTimeout(stop, FOLLOW_MS);
    // As the keys rise, Android can shrink the page past its size there and back, and the lift made for the short one lands late.
    const again = () => {
      clearTimeout(settled);
      clearTimeout(done);
      settled = settle();
      done = setTimeout(stop, FOLLOW_MS);
    };
    scroll.resized.add(again);

    return () => {
      if (first != null) cancelAnimationFrame(first);
      clearTimeout(settled);
      clearTimeout(done);
      stop();
    };
  }, [refusal, scroll]);

  return null;
}

function bringRefused(
  scroll: ScreenScrollView,
  { shown, summary, faded = 0 }: Refusal,
  from: number,
): void {
  const view = scroll.ref.current;
  const content = view?.getInnerViewRef();
  const host = view?.getNativeScrollRef();
  const field = shown.current;
  if (view == null || content == null || host == null || field == null) return;
  const placed = (part: ViewInstance | null, then: (at: InContent | null) => void) =>
    part == null
      ? then(null)
      : part.measureLayout(
          content,
          (_x, contentY, _w, height) => then({ contentY, height }),
          () => then(null),
        );

  placed(field, (at) => {
    if (at == null) return;
    placed(summary.current, (above) =>
      host.measureInWindow((_x, y, _w, height) => {
        const keys = keyboardTopNow(scroll.origin.current);
        const to = restsAfterRefusal(
          {
            ...at,
            offset: from,
            shown: shownAboveKeys(keys, { y, height }) - (keys == null ? faded : 0),
            margin: tokens.spaceLg,
          },
          above,
        );
        if (Math.abs(to - scroll.offset.current) > 1) view.scrollTo({ y: to, animated: true });
      }),
    );
  });
}
