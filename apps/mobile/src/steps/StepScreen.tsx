import { useTranslation } from 'react-i18next';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { QuietButton } from '../components/Buttons.tsx';
import { controlTaken } from '../components/focusedField.ts';
import {
  useBarOver,
  useKeysCover,
  useKeysUp,
  useOnScreenKeysUp,
  watchKeyboardTop,
} from '../components/keyboardWatch.ts';
import { stepShown } from '../components/landedScreen.ts';
import { moveScreenReaderFocus } from '../components/screenReaderFocus.ts';
import {
  ScreenScroll,
  SETTLED_MS,
  useFocusedFieldAboveKeys,
  useFocusedFieldAboveToast,
  useScreenScrollView,
  useWindowOrigin,
} from '../components/Screen.tsx';
import { watchTurn } from '../components/turnWatch.ts';
import { dockInline, sheetPinnedBelowTop, stepAvoidsKeys, stepFoot } from '../kit/keyboard.ts';
import { atAccessibilitySizes } from '../layout/textSize.ts';
import { useLayout } from '../layout/useLayout.ts';
import { glide } from '../motion.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import { tokens } from '../theme/tokens.ts';
import { stepFill } from '../kit/stepFill.ts';
import { backAfterDip } from '../kit/turn.ts';

/** Inside the iPad's sheet, which UIKit lifts away from the keys itself and which has no safe area of its own. */
export const InSheet = createContext(false);

export function useInSheet(): boolean {
  return useContext(InSheet);
}

/** On iPad the steps come up as a sheet; on a phone they fill the screen. */
export function useStepsInSheet(): boolean {
  const { kind } = useLayout();

  return Platform.OS === 'ios' && kind !== 'phone';
}

/** react-native-screens sizes the first scroll view it finds in a sheet's content to the whole sheet, and keeps resizing it there: this one is found first, so a step's own is never held over Back. Each screen pushed in the sheet becomes its content in turn, so the sheet's layout and every step in the sheet carry one; neither is a duplicate of the other (sc-155979). */
export function SheetsScrollView({ on }: { on: boolean }) {
  if (!on) return null;

  return (
    <ScrollView
      pointerEvents="none"
      scrollEnabled={false}
      style={styles.offstage}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

export type NavLeft = 'back' | 'close' | { label: string; onPress: () => void } | null;

export function NavBar({
  left = 'back',
  onLeft,
  step,
  right,
  testID = 'steps',
}: {
  left?: NavLeft;
  onLeft: () => void;
  /** Which step of how many; a half step is a step just done, its bar part way to the next. */
  step?: readonly [number, number];
  right?: { label: string; onPress: () => void };
  testID?: string;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  // On one line, Sign out pushes Skip off a phone's screen at the largest text sizes.
  const twoLines =
    left != null && typeof left === 'object' && right != null && atAccessibilitySizes(fontScale);

  return (
    <View style={[styles.bar, twoLines && styles.barTwoLines]}>
      {left === 'back' || left === 'close' ? (
        <Pressable
          style={styles.icon}
          onPress={onLeft}
          accessibilityRole="button"
          accessibilityLabel={left === 'back' ? t('steps.back') : t('steps.close')}
          hitSlop={tokens.spaceXxs}
          onFocus={controlTaken}
          testID={`${testID}.${left}`}
        >
          <Svg
            width={tokens.space3xl}
            height={tokens.space3xl}
            viewBox="0 0 24 24"
            fill="none"
            stroke={tokens.colorInk}
            strokeWidth={2.3}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d={left === 'close' ? CLOSE : ANDROID ? BACK_ANDROID : BACK_IOS} />
          </Svg>
        </Pressable>
      ) : left != null ? (
        <QuietButton label={left.label} onPress={left.onPress} testID={`${testID}.left`} />
      ) : (
        <View style={styles.spare} />
      )}
      <View style={[styles.rest, twoLines && styles.restBelow]}>
        {step != null ? <StepBar step={step[0]} steps={step[1]} /> : <View style={styles.grow} />}
        {right != null ? (
          <QuietButton label={right.label} onPress={right.onPress} testID={`${testID}.right`} />
        ) : (
          <View style={styles.spare} />
        )}
      </View>
    </View>
  );
}

const ANDROID = Platform.OS === 'android';

const BACK_IOS = 'M15 4.5 7.5 12l7.5 7.5';
const BACK_ANDROID = 'M20 12H4.5M11 5.5 4.5 12l6.5 6.5';
const CLOSE = 'M6 6l12 12M18 6 6 18';

/** Fills from the step before to this one as the screen comes in; a screen reader hears "Step 2 of 4". */
export function StepBar({ step, steps }: { step: number; steps: number }) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const whole = Math.ceil(step);
  const [fill] = useState(() => new Animated.Value(stepFill(Math.max(0, step - 1), steps)));
  const first = useRef(true);

  useEffect(() => {
    const to = stepFill(step, steps);
    if (reduced) {
      fill.setValue(to);
      return;
    }
    const run = glide(fill, to, first.current ? tokens.motionSlow : tokens.motionBase);
    first.current = false;
    run.start();

    return () => run.stop();
  }, [fill, reduced, step, steps]);

  return (
    <View
      style={styles.track}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('steps.stepOf', { step: Math.min(whole, steps), steps })}
      accessibilityValue={{ min: 0, max: steps, now: Math.min(whole, steps) }}
    >
      <Animated.View style={[styles.fill, { transform: [{ scaleX: fill }] }]} />
    </View>
  );
}

const SHEET_PINNED = sheetPinnedBelowTop(Platform.OS, Platform.Version);

export function StepScreen({
  nav,
  children,
  foot,
  centred = false,
  waiting = false,
}: {
  nav?: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
  /** Content in the middle of the screen, as welcome and the endings with no bar are. */
  centred?: boolean;
  /** Still reading what it shows: not yet a landing the landing toast is said over (sc-87539). */
  waiting?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { kind } = useLayout();
  const inSheet = useInSheet();
  const keysUp = useKeysUp();
  // A bar over a hardware keyboard never takes the foot from the dock (sc-121298).
  const keysOnScreen = useOnScreenKeysUp();
  const { width } = useWindowDimensions();
  const side = inSheet ? tokens.space5xl : width < 380 ? tokens.spaceXl : tokens.space3xl;
  const top = inSheet ? tokens.spaceLg : insets.top;
  const barOver = useBarOver();
  const measured = !stepAvoidsKeys(Platform.OS, kind === 'phone');
  const { bottom, avoids } = stepFoot({
    measured,
    keysOnScreen,
    barOver,
    keysUp,
    inSheet,
    safeBottom: insets.bottom,
    gap: tokens.spaceXl,
    edge: tokens.spaceLg,
  });
  const page = useRef<ViewInstance>(null);
  const sheetTop = inSheet ? insets.top + SHEET_PINNED : 0;
  const origin = useWindowOrigin();
  // Neither avoiding view hears of keys already up as a screen opens, and UIKit lifts an iPad's sheet only to the top, where a tall one still runs under them.
  const { cover, measure: measureCover } = useKeysCover(page, origin, {
    on: measured,
    offset: sheetTop,
    bar: keysOnScreen ? 0 : barOver,
  });
  // The lifts read the keys against the sheet's own frame, as the cover does.
  const { screenScroll, scrollProps } = useScreenScrollView(sheetTop);
  useFocusedFieldAboveToast(screenScroll);
  useFocusedFieldAboveKeys(screenScroll, measured && !ANDROID);
  const [sizes, setSizes] = useState({ shown: 0, foot: 0, field: 0, group: 0 });
  const measuredAs = (key: 'shown' | 'foot') => (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setSizes((was) => (was[key] === height ? was : { ...was, [key]: height }));
  };
  const [contentHeight, setContentHeight] = useState(0);
  const [inline, setInline] = useState(false);
  const nextInline = dockInline({
    keysUp: keysOnScreen,
    hasFoot: foot != null,
    sizes,
    inline,
    margin: tokens.spaceLg,
  });
  if (nextInline !== inline) setInline(nextInline);
  const footRef = useRef<ViewInstance>(null);
  const wasInline = useRef(inline);
  const hasFoot = foot != null;
  const shown = useRef<ReturnType<typeof stepShown> | null>(null);
  const footInPage = useRef(inline);

  const columnRef = useRef<ViewInstance>(null);

  // Measured as it slides in, the step would be placed where it is passing: it is placed only once it has landed.
  const placeStep = useCallback(() => {
    if (shown.current == null) return;
    columnRef.current?.measureInWindow((x, _y, width) => {
      const column = { x, width };
      if (footRef.current == null) shown.current?.placed({ column, foot: null });
      else
        footRef.current.measureInWindow((_x, y) =>
          shown.current?.placed({ column, foot: { top: footInPage.current ? null : y } }),
        );
    });
  }, []);

  useEffect(() => {
    if (waiting) return undefined;
    const step = stepShown();
    const landed = setTimeout(() => {
      shown.current = step;
      placeStep();
    }, SETTLED_MS);

    return () => {
      clearTimeout(landed);
      shown.current = null;
      step.left();
    };
  }, [placeStep, waiting]);

  useEffect(() => {
    footInPage.current = inline;
    placeStep();
  }, [inline, hasFoot, placeStep]);

  // The keys move the foot without laying it out again where the page pads for them, or a sheet rises clear of them.
  useEffect(() => {
    if (!hasFoot) return undefined;
    let settled: ReturnType<typeof setTimeout> | undefined;
    const unwatch = watchKeyboardTop(
      () => 0,
      () => {
        placeStep();
        clearTimeout(settled);
        settled = setTimeout(placeStep, SETTLED_MS);
      },
    );

    return () => {
      clearTimeout(settled);
      unwatch();
    };
  }, [hasFoot, placeStep]);

  // Apple's Paste control takes the keys down for a moment before a found code refocuses its boxes: a group forgotten then docks the foot over its Paste (sc-99215).
  useEffect(() => {
    if (!keysUp) {
      const forget = setTimeout(
        () => setSizes((was) => (was.group === 0 ? was : { ...was, group: 0 })),
        SETTLED_MS,
      );

      return () => clearTimeout(forget);
    }
    TextInput.State.currentlyFocusedInput()?.measure((_x, _y, _w, height) => {
      setSizes((was) => (was.field === height ? was : { ...was, field: height }));
    });

    return undefined;
  }, [keysUp]);

  // In that dip the scroll view grows over the keys' room, and a screen too short to fill it is pulled back by as much: the keys return with Paste under the docked foot (sc-99215).
  useEffect(() => {
    const dip = backAfterDip(
      () => screenScroll.offset.current,
      (y) => screenScroll.ref.current?.scrollTo({ y, animated: false }),
    );
    const hidden = Keyboard.addListener(
      ANDROID ? 'keyboardDidHide' : 'keyboardWillHide',
      dip.hidden,
    );
    const shown = Keyboard.addListener(ANDROID ? 'keyboardDidShow' : 'keyboardWillShow', dip.shown);
    const unwatchTurn = watchTurn(dip.turned);

    return () => {
      dip.cancel();
      hidden.remove();
      shown.remove();
      unwatchTurn();
    };
  }, [screenScroll]);

  // The field's own lines, a rule or an error under it, have to fit above a docked foot too, kept apart from the input height so whichever lands last cannot undo the other.
  useEffect(() => {
    const needs = (height: number) =>
      setSizes((was) => (was.group === height ? was : { ...was, group: height }));
    screenScroll.focusedGroup.add(needs);

    return () => {
      screenScroll.focusedGroup.delete(needs);
    };
  }, [screenScroll]);

  // The foot remounts as it moves, and a press on it that sent the keys down would leave the screen reader on nothing.
  useEffect(() => {
    const docking = wasInline.current && !inline;
    const undocking = !wasInline.current && inline;
    wasInline.current = inline;
    // A lift the keys asked for while the bar rested on them was for less room than the scroll now has.
    if (undocking) screenScroll.settle();
    if (!docking) return;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (on) moveScreenReaderFocus(footRef.current);
    });
  }, [inline, screenScroll]);

  const footView = (
    <View
      style={[
        styles.edge,
        styles.foot,
        inline ? styles.inlineFoot : { paddingHorizontal: side, paddingBottom: bottom },
      ]}
      onLayout={(event) => {
        if (!inline) measuredAs('foot')(event);
        placeStep();
      }}
    >
      <View ref={footRef} style={[styles.column, styles.footColumn]} onLayout={placeStep}>
        {foot}
      </View>
    </View>
  );

  return (
    <>
      {/* react-native-screens takes each screen pushed in the sheet as the sheet's content and sizes the first scroll view it finds there to the sheet, so this one goes first (sc-155979). */}
      <SheetsScrollView on={inSheet} />
      <View
        ref={page}
        testID="step.page"
        style={[styles.page, { paddingTop: top }, measured && { paddingBottom: cover }]}
        onLayout={measured ? measureCover : undefined}
      >
        <KeyboardAvoidingView
          testID="step.avoid"
          style={styles.grow}
          behavior="padding"
          enabled={avoids}
        >
          {nav != null && (
            <View style={[styles.edge, { paddingHorizontal: side }]}>
              <View style={styles.column}>{nav}</View>
            </View>
          )}
          <ScrollView
            {...scrollProps}
            testID="step.scroll"
            onLayout={(event) => {
              scrollProps.onLayout(event);
              measuredAs('shown')(event);
            }}
            style={styles.grow}
            contentContainerStyle={[
              styles.content,
              { paddingHorizontal: side },
              centred && styles.centred,
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onContentSizeChange={(_, height) => setContentHeight(height)}
            // Android makes a scrolling ScrollView focusable, so TalkBack stops on it and reads the hidden text under it; out of the tree, TalkBack cannot scroll to a field below the fold, so it stays in while the form overflows (sc-35415).
            importantForAccessibility={
              Platform.OS === 'android' && contentHeight <= sizes.shown ? 'no' : 'auto'
            }
          >
            <ScreenScroll.Provider value={screenScroll}>
              <View ref={columnRef} style={styles.column} onLayout={placeStep}>
                {children}
              </View>
              {inline && footView}
            </ScreenScroll.Provider>
          </ScrollView>
          {foot != null && !inline && footView}
        </KeyboardAvoidingView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.colorPage },
  offstage: { position: 'absolute', width: 0, height: 0 },
  grow: { flex: 1 },
  edge: { alignItems: 'center' },
  column: { width: '100%', maxWidth: 480 },
  footColumn: { gap: tokens.spaceXs },
  content: { flexGrow: 1, alignItems: 'center', paddingBottom: tokens.spaceXl },
  centred: { justifyContent: 'center' },
  foot: { paddingTop: tokens.spaceLg },
  inlineFoot: { width: '100%' },
  bar: { minHeight: tokens.sizeHit, flexDirection: 'row', alignItems: 'center' },
  barTwoLines: { flexDirection: 'column', alignItems: 'flex-start' },
  rest: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  // The progress bar's own margin would set it in from Sign out above it.
  restBelow: { flex: 0, alignSelf: 'stretch', marginLeft: -tokens.spaceLg },
  icon: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    marginLeft: -tokens.spaceLg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spare: { width: tokens.space5xl },
  track: {
    flex: 1,
    height: tokens.spaceXxs,
    marginHorizontal: tokens.spaceLg,
    borderRadius: tokens.spaceHair,
    backgroundColor: tokens.colorTrack,
    overflow: 'hidden',
  },
  fill: {
    width: '100%',
    height: '100%',
    borderRadius: tokens.spaceHair,
    backgroundColor: tokens.colorAccentHover,
    transformOrigin: 'left',
  },
});
