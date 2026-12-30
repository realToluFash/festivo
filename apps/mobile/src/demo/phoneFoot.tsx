import {
  type ReactNode,
  type Ref,
  type RefObject,
  createContext,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import {
  type FocusEvent,
  type GestureResponderEvent,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  StyleSheet,
  View,
  type ViewInstance,
} from 'react-native';

import { useWindowOrigin } from '../components/Screen.tsx';
import { useScreenReaderOn } from '../components/screenReaderFocus.ts';
import { BOARD } from './overviewStages/overviewStagesTokens.ts';
import { isPressedRow, isWholeRow } from './pressedRow.tsx';

const LEAST = 44;
const LAYOUT_HAIR = 0.01;
const CLEAR = 8;
const SETTLES_MS = 160;
const TAP_MS = 1000;
const WINDOW_OVER = 'RN:ModalHostView';
const FIELD = /TextInput/u;

interface Foot {
  fade: RefObject<ViewInstance | null>;
  tall: number;
}

const FootKept = createContext<Foot | null>(null);

export type TakesPress = (event: GestureResponderEvent) => boolean;

export function PhoneFoot({
  tall,
  fade,
  children,
}: {
  /** Null on an iPad, which has no tabs at its foot; 0 while a phone's page ends over something else. */
  tall: number | null;
  fade?: RefObject<ViewInstance | null>;
  children: ReactNode;
}) {
  const own = useRef<ViewInstance>(null);
  const foot = useMemo(() => (tall == null ? null : { fade: fade ?? own, tall }), [fade, tall]);

  return <FootKept.Provider value={foot}>{children}</FootKept.Provider>;
}

export function TabFade({
  image = BOARD.footFade,
  testID,
}: {
  image?: string;
  testID?: string | undefined;
}) {
  const { fade, tall = 0 } = useContext(FootKept) ?? {};
  if (fade == null || tall === 0) return null;

  return (
    <View
      ref={fade}
      collapsable={false}
      style={[styles.fade, { height: tall, backgroundImage: image }]}
      pointerEvents="none"
      testID={testID}
    />
  );
}

/** Whether a touch between the tabs goes on to the page, which answers none there and still scrolls. */
export function useTouchesGoOn(): boolean {
  return (useContext(FootKept)?.tall ?? 0) > 0;
}

/** How far over the foot a page ends while a screen reader is on: VoiceOver scrolls what it goes to only as far as the page's own end. */
export function useEndsOver(): number {
  const tall = useContext(FootKept)?.tall ?? 0;

  return useScreenReaderOn() ? tall : 0;
}

export interface Band {
  top: number;
  bottom: number;
}

export function bandOf(view: ViewInstance | null): Band | null {
  let band: Band | null = null;
  view?.measureInWindow((_x, top, _wide, tall) => {
    if (tall > 0) band = { top, bottom: top + tall };
  });

  return band;
}

export function* outFrom(
  target: number | ViewInstance | undefined,
  page?: number | ViewInstance,
): Generator<ViewInstance> {
  let view = typeof target === 'object' ? target : null;
  while (view != null && view !== page) {
    yield view;
    view = view.parentElement as ViewInstance | null;
  }
}

const never = () => false;
const none = () => 0;

interface Page {
  frame: RefObject<ViewInstance | null>;
  scrollsBy: (down: number) => void;
  /** How much of its top a line that stays there covers. */
  covered?: () => number;
  /** Takes the rest of a repeated tap too. */
  tapGoesOn?: () => boolean;
}

/** From its fade down a phone's page scrolls, and nothing in it is pressed; a row that crosses the fade's edge is pressed once enough of it stands over that. `takesPress` goes on what the page scrolls: on a view around the scroll it stops the scrolling too. A screen reader presses the middle of what it is on, wherever that is. */
export function usePressEnds({ frame, scrollsBy, covered = none, tapGoesOn = never }: Page) {
  const foot = useContext(FootKept);
  const reader = useScreenReaderOn();
  const origin = useWindowOrigin();
  const took = useRef(-Infinity);
  const waits = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(waits.current), []);
  const edgeNow = () => bandOf(foot?.fade.current ?? null)?.top ?? null;

  const takes: TakesPress = ({ nativeEvent, target, currentTarget }) => {
    const edge = reader ? null : edgeNow();
    if (edge == null) return false;
    const out = [...outFrom(target, currentTarget)];
    if (out.some(({ tagName }) => tagName === WINDOW_OVER)) return false;
    if (nativeEvent.pageY + origin >= edge) return true;
    const row = bandOf(out.find((view) => isPressedRow(view)) ?? null);

    return row != null && row.bottom > edge + LAYOUT_HAIR && edge - row.top < LEAST - LAYOUT_HAIR;
  };
  const bring = (view: ViewInstance) => {
    const [edge, page] = [edgeNow(), bandOf(frame.current)];
    const around = [...outFrom(view)];
    const [row, whole] = [bandOf(view), bandOf(around.find((one) => isWholeRow(one)) ?? null)];
    if (edge == null || page == null || row == null) return;
    const from = page.top + covered() + CLEAR;
    const until = edge - CLEAR;
    const seen = whole != null && whole.bottom - whole.top <= until - from ? whole : row;
    const by = Math.min(seen.bottom - until, seen.top - from);
    if (by > 0) scrollsBy(by);
  };

  return {
    endsOver: useEndsOver(),
    takesPress: (event: GestureResponderEvent) => {
      if (tapGoesOn()) return true;
      const taken = takes(event);
      took.current = taken ? Date.now() : -Infinity;

      return taken;
    },
    /** Goes on or around the page. A field takes a tap from iOS itself, whoever has taken the press. */
    onFocus: ({ target }: FocusEvent) => {
      clearTimeout(waits.current);
      const [view] = outFrom(target);
      if (foot == null || view == null) return;
      if (!FIELD.test(view.tagName)) waits.current = setTimeout(() => bring(view), SETTLES_MS);
      else if (Date.now() - took.current < TAP_MS) view.blur();
    },
  };
}

/** A page's scroll on a phone, over the tab bar and its fade. Anywhere else it is a scroll like any other. */
export function FootScroll({
  ref,
  foot,
  covered = none,
  tapGoesOn = never,
  style,
  contentContainerStyle,
  onScroll,
  children,
  ...rest
}: ScrollViewProps & {
  ref?: Ref<ScrollViewInstance>;
  foot: number;
  covered?: () => number;
  tapGoesOn?: () => boolean;
}) {
  const over = useContext(FootKept) != null;
  const own = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  useImperativeHandle(ref, () => own.current as ScrollViewInstance, []);
  const { endsOver, takesPress, onFocus } = usePressEnds({
    frame: own as unknown as RefObject<ViewInstance | null>,
    covered,
    tapGoesOn,
    scrollsBy: (down) => own.current?.scrollTo({ y: offset.current + down, animated: false }),
  });
  if (!over)
    return (
      <ScrollView
        {...rest}
        ref={own}
        style={style}
        contentContainerStyle={[contentContainerStyle, { paddingBottom: foot }]}
        onScroll={onScroll}
      >
        {children}
      </ScrollView>
    );

  return (
    <ScrollView
      {...rest}
      ref={own}
      style={[style, { marginBottom: endsOver }]}
      contentContainerStyle={{ paddingBottom: Math.max(0, foot - endsOver) }}
      onScroll={(event) => {
        offset.current = event.nativeEvent.contentOffset.y;
        onScroll?.(event);
      }}
    >
      <View
        style={contentContainerStyle}
        onStartShouldSetResponderCapture={takesPress}
        onFocus={onFocus}
      >
        {children}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
