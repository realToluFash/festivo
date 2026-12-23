import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EscapeAsBack } from '../../components/EscapeAsBack.tsx';
import { FocusNav, type FocusVerb } from '../../components/FocusNav.tsx';
import { useFocusedFieldInSight } from '../../components/focusedFieldInSight.ts';
import { holdKeysUnderLayer, useKeysCover, useKeysUp } from '../../components/keyboardWatch.ts';
import { pickerTookBack } from '../../components/listPickerBack.ts';
import {
  OwnWindowOrigin,
  SETTLED_MS,
  ScreenScroll,
  useBodyScreenScroll,
  useWindowOrigin,
} from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { Pill } from '../../components/SettingsParts.tsx';
import { useShellLayout } from '../../components/settingsShell.ts';
import { SilentWindowName, useFocusBack, useWindowTurn } from '../../components/Sheet.tsx';
import type { Layer } from '../../components/SummaryOverlays.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { useSystemBack } from '../../components/useSystemBack.ts';
import { LAYER_WIDTH, layerSheetFoot, tabletSheetScrim } from '../../kit/sheet.ts';
import { TURNS_WITH_THE_APP } from '../../layout/orientations.ts';
import { useOpenSheet } from '../../openSheets.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';
import { useModalOpen } from '../../updateRequired.ts';
import { PROPOSED } from '../pagePattern/pagePatternTokens.ts';

/** The iPad sheet: the reading column upright, two columns on its side (AddGuestRefined-19 and -20). */
const SHEET_WIDE = 920;

export interface PrimaryAsk {
  title: string;
  line: string;
  /** The filled button, and what Back and the escape do: it keeps the work. */
  keep: { label: string; onPress: () => void; testID: string };
  other: { label: string; onPress: () => void; removes?: boolean; testID: string };
  testID: string;
}

/** To the title, or first to the field a sheet opens ready to type in. */
function useTitleFocus(
  up: boolean,
  covered: boolean,
  startsIn?: RefObject<TextInputInstance | null>,
): RefObject<TextHandle | null> {
  const title = useRef<TextHandle>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!up || covered) return;
    const move = setTimeout(() => {
      moveScreenReaderFocus((started.current ? null : startsIn?.current) ?? title.current);
      started.current = true;
    }, SETTLED_MS);

    return () => clearTimeout(move);
  }, [up, covered, startsIn]);

  return title;
}

/** A pinned header over a scroller that keeps its focused field above the keys. */
function KeptBody({
  toTop = 0,
  scrollEnabled = true,
  foot,
  fills,
  children,
}: {
  toTop?: number;
  scrollEnabled?: boolean;
  foot: number;
  fills: boolean;
  children: ReactNode;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const windowOrigin = useWindowOrigin();
  const origin = useRef(windowOrigin);
  const screenScroll = useBodyScreenScroll(scroll, offset, origin);
  const sight = useFocusedFieldInSight(scroll, offset, origin, screenScroll.answeringNow);
  const reduced = useReducedMotion();
  const wentToTop = useRef(toTop);
  const { hold } = sight;

  useEffect(() => {
    origin.current = windowOrigin;
  }, [windowOrigin]);

  useEffect(() => {
    if (toTop === wentToTop.current) return;
    wentToTop.current = toTop;
    hold();
    scroll.current?.scrollTo({ y: 0, animated: !reduced });
  }, [toTop, reduced, hold]);

  return (
    <ScrollView
      ref={scroll}
      style={[styles.page, fills ? styles.fill : styles.shrink]}
      contentContainerStyle={[styles.body, { paddingBottom: foot }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      scrollEnabled={scrollEnabled}
      scrollEventThrottle={16}
      // With the keys up an iPad sheet's Done is so near the top that iOS takes its tap for the status bar's too, and the form would lose its place.
      scrollsToTop={fills}
      onLayout={() => {
        sight.resized();
        screenScroll.resized.forEach((follow) => follow());
      }}
      onScroll={(event) => {
        offset.current = event.nativeEvent.contentOffset.y;
        sight.scrolled();
        screenScroll.scrolled.forEach((landed) => landed(offset.current));
      }}
      onTouchStart={() => sight.touched(true)}
      onTouchEnd={() => sight.touched(false)}
      onTouchCancel={() => sight.touched(false)}
      onScrollBeginDrag={() => sight.dragged(true)}
      onScrollEndDrag={() => sight.dragged(false)}
      onMomentumScrollBegin={() => sight.glided(true)}
      onMomentumScrollEnd={() => sight.glided(false)}
    >
      <ScreenScroll.Provider value={screenScroll}>{children}</ScreenScroll.Provider>
    </ScrollView>
  );
}

/** FocusedScreen as sc-190516 proposes it: the grouped page under a pinned header, and on an iPad a sheet wide enough for the form's one or two columns. A demo copy, since the product's sheet stops at 540; the change lands in src/components. */
export function AddGuestShell({
  open,
  title,
  verb,
  waits,
  onCancel,
  opener,
  ask,
  over,
  toTop,
  scrollEnabled,
  children,
}: {
  open: boolean;
  title: string;
  verb: FocusVerb;
  waits: boolean;
  onCancel: () => void;
  opener: RefObject<ScreenReaderTarget | null>;
  ask: PrimaryAsk | null;
  over: Layer | null;
  toTop: number;
  scrollEnabled: boolean;
  children: ReactNode;
}) {
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const keysUp = useKeysUp();
  const { shown, gone } = useWindowTurn(useModalOpen(open));
  const covered = ask != null || over != null;
  const heading = useTitleFocus(shown, covered);
  const cancel = waits ? () => {} : onCancel;
  const close = ask != null ? ask.keep.onPress : over != null ? over.onClose : cancel;
  useFocusBack(open, opener);
  useOpenSheet(open, close);

  return (
    <Modal
      visible={shown}
      transparent
      animationType={reduced ? 'none' : phone ? 'slide' : 'fade'}
      supportedOrientations={TURNS_WITH_THE_APP}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (!pickerTookBack()) close();
      }}
      onDismiss={gone}
    >
      {Platform.OS === 'android' && <SilentWindowName />}
      <OwnWindowOrigin arrived={shown}>
        <KeyboardAvoidingView
          style={[styles.fill, phone ? styles.page : styles.dimmed]}
          behavior="padding"
        >
          <View
            style={[styles.fill, !phone && [styles.centred, tabletSheetScrim({ keysUp, insets })]]}
          >
            <View
              style={
                phone
                  ? [styles.fill, styles.card, { paddingTop: insets.top }]
                  : [
                      styles.sheet,
                      {
                        maxWidth: layout === 'landscape' ? SHEET_WIDE : PROPOSED.sizeReadingColumn,
                      },
                    ]
              }
              accessibilityViewIsModal
              onAccessibilityEscape={cancel}
              accessibilityElementsHidden={covered}
              importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
              testID="addGuest"
            >
              <FocusNav
                title={title}
                titleRef={heading}
                verb={verb}
                back={undefined}
                cancels
                waits={waits}
                onCancel={cancel}
                cancelTestID="addGuest.cancel"
              />
              <KeptBody
                toTop={toTop}
                scrollEnabled={scrollEnabled}
                fills={phone}
                foot={(phone && !keysUp ? insets.bottom : 0) + tokens.space5xl}
              >
                {children}
              </KeptBody>
            </View>
            {covered && (
              <View style={[StyleSheet.absoluteFill, styles.over]} pointerEvents="box-none">
                {over?.layer}
                {ask != null && <PrimaryAskLayer {...ask} />}
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </OwnWindowOrigin>
      <EscapeAsBack />
    </Modal>
  );
}

/** A sheet over the form in the form's own window, its header pinned so Done stays in reach with the keys up. */
export function OverSheet({
  title,
  verb,
  onCancel,
  covered,
  startsIn,
  children,
}: {
  title: string;
  verb: FocusVerb;
  onCancel: () => void;
  covered: boolean;
  /** The field that has the cursor as the sheet opens. */
  startsIn?: RefObject<TextInputInstance | null> | undefined;
  children: ReactNode;
}) {
  const phone = useShellLayout() === 'phone';
  const insets = useSafeAreaInsets();
  const layer = useRef<ViewInstance>(null);
  const { cover, measure } = useKeysCover(layer, useWindowOrigin());
  const heading = useTitleFocus(true, covered, startsIn);
  useSystemBack(!covered, onCancel);

  return (
    <View
      ref={layer}
      onLayout={measure}
      style={[
        StyleSheet.absoluteFill,
        styles.scrim,
        phone
          ? { paddingTop: insets.top + tokens.spaceXxl, paddingBottom: cover }
          : [styles.centred, { paddingBottom: cover }],
      ]}
    >
      <View
        style={phone ? styles.overPhone : styles.overWide}
        accessibilityViewIsModal
        onAccessibilityEscape={onCancel}
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        testID="addGuest.companion"
      >
        <FocusNav
          title={title}
          titleRef={heading}
          verb={verb}
          back={undefined}
          cancels
          waits={false}
          onCancel={onCancel}
          cancelTestID="addGuest.companion.cancel"
        />
        <KeptBody
          fills={phone}
          foot={layerSheetFoot({ os: Platform.OS, phone, bottomInset: insets.bottom })}
        >
          {children}
        </KeptBody>
      </View>
    </View>
  );
}

/** The app's question with the way that keeps the work filled (sc-190516): Change the name, Keep editing. */
function PrimaryAskLayer({ title, line, keep, other, testID }: PrimaryAsk) {
  const heading = useRef<TextHandle>(null);
  const kept = useRef(false);

  useEffect(() => {
    const giveKeysBack = holdKeysUnderLayer();
    const focus = setTimeout(() => moveScreenReaderFocus(heading.current), SETTLED_MS);

    return () => {
      clearTimeout(focus);
      giveKeysBack(kept.current);
    };
  }, []);

  const keepIt = () => {
    kept.current = true;
    keep.onPress();
  };

  return (
    <View style={[StyleSheet.absoluteFill, styles.centred, styles.askScrim]}>
      <View
        style={styles.dialog}
        accessibilityViewIsModal
        onAccessibilityEscape={keepIt}
        testID={testID}
      >
        <ScrollView bounces={false} contentContainerStyle={styles.dialogIn}>
          <Text ref={heading} size={18} weight="bold" accessibilityRole="header">
            {title}
          </Text>
          <Text size={15} style={styles.secondary}>
            {line}
          </Text>
          <View style={styles.actions}>
            <Pill label={keep.label} grows onPress={keepIt} testID={keep.testID} />
            <Pressable
              onPress={other.onPress}
              style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={other.label}
              testID={other.testID}
            >
              <Text
                size={16}
                weight="semibold"
                accessible={false}
                style={other.removes === true ? styles.broken : styles.accent}
              >
                {other.label}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  page: { backgroundColor: PROPOSED.colorPageGrouped },
  card: { backgroundColor: tokens.colorCard },
  dimmed: { backgroundColor: tokens.scrimDialog },
  scrim: { backgroundColor: tokens.scrimSheet },
  askScrim: { padding: tokens.spaceXxl, backgroundColor: tokens.scrimDialog },
  centred: { alignItems: 'center', justifyContent: 'center' },
  body: { padding: tokens.spaceLg, gap: tokens.spaceLg },
  sheet: {
    width: '100%',
    maxHeight: '100%',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: tokens.colorBorder,
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
  },
  over: { elevation: tokens.elevationNative.popover.android.elevation + 1 },
  overPhone: {
    flex: 1,
    overflow: 'hidden',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    backgroundColor: tokens.colorCard,
  },
  overWide: {
    width: LAYER_WIDTH,
    maxWidth: '92%',
    maxHeight: '92%',
    overflow: 'hidden',
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '100%',
    borderRadius: tokens.space3xl,
    backgroundColor: tokens.colorCard,
  },
  dialogIn: { gap: tokens.spaceSm, padding: tokens.space3xl, paddingBottom: tokens.spaceLg },
  actions: { gap: tokens.spaceXs, paddingTop: tokens.spaceMd },
  quiet: { minHeight: tokens.sizeHit, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary, lineHeight: 15 * 1.45 },
  accent: { color: tokens.colorAccentText },
  broken: { color: tokens.colorBrokenText },
});
