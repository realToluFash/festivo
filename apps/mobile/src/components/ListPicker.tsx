import { type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ViewInstance,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import type { EscapeAsBackHandle } from '../../modules/escape-as-back/index.ts';
import { currentLocale } from '../i18n/index.ts';
import { fieldDefaults, fieldName, refusedHint, withInvalid } from '../kit/fields.ts';
import { searchBesideTitle } from '../kit/keyboard.ts';
import { TURNS_WITH_THE_APP } from '../layout/orientations.ts';
import { CONTROL_TEXT_SIZE } from '../layout/textSize.ts';
import { useLayout } from '../layout/useLayout.ts';
import { useBoldText } from '../theme/boldText.ts';
import { inputFaced } from '../theme/fonts.ts';
import { tokens } from '../theme/tokens.ts';
import { useReducedMotion } from '../reducedMotion.ts';
import { useOpenSheet } from '../openSheets.ts';
import { useModalOpen } from '../updateRequired.ts';
import { FocusEdge, focusEdge, useFocusEdge, useHeld, useRefused } from './Field.tsx';
import { controlTaken } from './focusedField.ts';
import { useScreenReaderOn } from './screenReaderFocus.ts';
import { LIFT, putKeysAway } from './keyboardWatch.ts';
import { COUNTRY_FIELD } from './listPickerField.ts';
import { createPickerChoice, PICKER_CHOICE } from './pickerChoice.ts';
import { usePickerFocusBack } from './pickerFocusBack.ts';
import { SETTLED_MS, Screen, useFocusOnAnswer } from './Screen.tsx';
import { SilentWindowName, WINDOW_ARRIVES_MS, useUnnamedWindow } from './Sheet.tsx';
import { Text, type TextHandle } from './Text.tsx';
import { UnseenName } from './UnseenName.tsx';
import { backBeneath, holdPickerBack } from './listPickerBack.ts';
import { EscapeAsBack } from './EscapeAsBack.tsx';
import { usePickerBack } from './usePickerBack.ts';

export interface Choice {
  code: string;
  name: string;
}

/** A select, as the artboard draws one: the chosen value in a field, and the whole list one tap away. */
export function ListPicker({
  label,
  placeholder = label,
  searchLabel,
  choices,
  value,
  onChange,
  onBackAfterPicker,
  disabled = false,
  readOnly = false,
  shown: drawn,
  wrong = false,
  line,
  pickerRef,
  testID,
}: {
  label: string;
  placeholder?: string;
  searchLabel: string;
  choices: readonly Choice[];
  value: string;
  onChange: (code: string) => void;
  onBackAfterPicker?: (() => void) | undefined;
  disabled?: boolean;
  /** Drawn and announced as a field that can't change, not as one that is only busy. */
  readOnly?: boolean;
  /** Drawn in place of the chosen name, as a phone's "🇬🇧 +44" is; the screen reader still hears the name. */
  shown?: string | undefined;
  /** A line about it shows under it: a refused text field's red edge, 2pt with focus (sc-30447). */
  wrong?: boolean;
  /** The line about it, where it sits in no Field whose line that is, as a phone's code beside its number does. */
  line?: string | null | undefined;
  /** For moving screen-reader focus here when it is the field refused first. */
  pickerRef?: RefObject<ViewInstance | null> | undefined;
  testID: string;
}) {
  const { t } = useTranslation();
  const locale = currentLocale();
  const { picker, show, keysBack } = usePickerBack<true>(null);
  const open = picker != null;
  const heldBack = useRef<ReturnType<typeof holdPickerBack> | null>(null);
  const windowRef = useRef<EscapeAsBackHandle>(null);
  const [pendingChoice] = useState(createPickerChoice);
  const pickerShown = useModalOpen(open);
  const reduced = useReducedMotion();
  const api36EnquiryCountry =
    Platform.OS === 'android' &&
    Platform.Version === 36 &&
    testID === 'enquiry.form.phone.country' &&
    onBackAfterPicker != null;
  const earlyCountryClose =
    api36EnquiryCountry && process.env.EXPO_PUBLIC_COUNTRY_EARLY_CLOSE === '1';
  const deferBackUntilDecorDetach =
    api36EnquiryCountry && process.env.EXPO_PUBLIC_COUNTRY_BACK_AFTER_DETACH === '1';
  const { windowUp, rise, risen } = usePickerRise(
    pickerShown,
    reduced,
    windowRef,
    earlyCountryClose,
  );
  const windowShown = useModalOpen(open || windowUp);
  useLayoutEffect(() => {
    if (windowShown) return;
    heldBack.current?.release();
    heldBack.current = null;
  }, [windowShown]);
  useLayoutEffect(
    () => () => {
      pendingChoice.cancel();
      heldBack.current?.release();
    },
    [pendingChoice],
  );
  const onScreen = windowUp && pickerShown;
  const unnamed = useUnnamedWindow(
    Platform.OS === 'android' && pickerShown,
    onScreen,
    null,
    reduced ? 0 : WINDOW_ARRIVES_MS,
  );
  const readerOn = useScreenReaderOn();
  const listFilling = useListFilling(
    Platform.OS === 'android' && readerOn,
    windowShown,
    onScreen && !unnamed,
  );
  const heading = useRef<TextHandle>(null);
  const ownField = useRef<ViewInstance>(null);
  const field = pickerRef ?? ownField;
  const focusBack = usePickerFocusBack(!windowShown, false, true);
  const [search, setSearch] = useState('');
  const searchNameID = useId();
  const searching = useHeld(false, search, undefined, setSearch);
  const searchEdge = useFocusEdge();
  const bold = useBoldText();
  const fieldEdge = useFocusEdge(controlTaken);
  const refused = useRefused(wrong, line);
  const { kind, width, height } = useLayout();
  const slide = rise.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });
  const beside = searchBesideTitle({ phone: kind === 'phone', width, height });

  // TalkBack otherwise puts its focus on Done, past the title (sc-42690).
  useFocusOnAnswer(
    Platform.OS === 'android' && onScreen && !unnamed ? true : undefined,
    heading,
    0,
  );

  const closeWindow = () => {
    focusBack.closing();
    show(null);
  };
  const close = () => {
    pendingChoice.cancel();
    heldBack.current?.release();
    heldBack.current = null;
    closeWindow();
  };
  useOpenSheet(open, close);
  const back = keysBack(onBackAfterPicker ?? backBeneath);
  const closeOnBack = () => {
    if (pendingChoice.settle()) back.onBack();
    else close();
  };
  const backFromWindow = () => {
    if (Platform.OS === 'android') back.onWindowBack?.(closeOnBack);
    else close();
  };

  const choose = (code: string) => {
    const commit = () => {
      onChange(code);
      setSearch('');
      if (Platform.OS === 'android') putKeysAway();
      if (Platform.OS === 'android' && onBackAfterPicker != null) {
        heldBack.current?.handOff(back.onBack);
        closeWindow();
      } else {
        close();
      }
    };
    pendingChoice.choose(
      () => (onBackAfterPicker == null ? undefined : windowRef.current?.hideKeysBeforeLeaving?.()),
      commit,
    );
  };

  const chosen = choices.find((choice) => choice.code === value)?.name ?? value;
  const blank = chosen === '';
  const name = blank ? label : `${label}: ${chosen}`;
  const needle = search.trim().toLocaleLowerCase(locale);
  const shown =
    needle === ''
      ? choices
      : choices.filter((choice) => choice.name.toLocaleLowerCase(locale).includes(needle));

  const searchField = (
    <View style={beside ? styles.searchBeside : undefined}>
      {/* TalkBack reads no placeholder once the search holds text, so these words name it then. */}
      <UnseenName nativeID={searchNameID}>{searchLabel}</UnseenName>
      <TextInput
        {...fieldDefaults(Platform.OS)}
        style={inputFaced([styles.search, focusEdge(searchEdge.focused, false)], 'sans', bold)}
        {...searching}
        {...searchEdge.edging}
        placeholder={searchLabel}
        {...fieldName(Platform.OS, searchLabel, {
          placeholder: searchLabel,
          filled: { held: search !== '', nameID: searchNameID },
        })}
        testID={`${testID}.search`}
      />
    </View>
  );

  return (
    <>
      <Pressable
        key={focusBack.openerKey}
        ref={field}
        style={[
          styles.field,
          readOnly && styles.fieldReadOnly,
          drawn != null && styles.fieldCompact,
          wrong && styles.fieldWrong,
        ]}
        onPress={() => {
          controlTaken();
          focusBack.opening(field);
          show(true);
          if (Platform.OS === 'android') {
            heldBack.current?.release();
            heldBack.current = holdPickerBack(closeOnBack);
          }
        }}
        {...fieldEdge.edging}
        disabled={disabled || readOnly}
        accessibilityRole={readOnly ? undefined : 'button'}
        accessibilityState={{ disabled: disabled || readOnly }}
        accessibilityLabel={refused == null ? name : withInvalid(name, refused.word)}
        accessibilityHint={refusedHint(refused, undefined)}
        aria-invalid={wrong}
        testID={testID}
      >
        <Text
          size={CONTROL_TEXT_SIZE}
          style={[blank ? styles.placeholder : styles.value, drawn != null && styles.valueCompact]}
        >
          {blank ? placeholder : (drawn ?? chosen)}
        </Text>
        {!readOnly && <Chevron />}
        {fieldEdge.focused && <FocusEdge wrong={wrong} />}
      </Pressable>

      <Modal
        visible={windowShown}
        animationType={SLIDES_INSIDE ? 'none' : 'slide'}
        supportedOrientations={TURNS_WITH_THE_APP}
        onRequestClose={backFromWindow}
        onShow={risen}
      >
        {Platform.OS === 'android' && <SilentWindowName />}
        {/* Keep listening while the picker slides away with the search field still mounted. */}
        <EscapeAsBack
          backBeneath
          keysBack={onBackAfterPicker == null ? undefined : back}
          leaving={!open && !readerOn}
          deferBackUntilDecorDetach={deferBackUntilDecorDetach}
          viewRef={windowRef}
        >
          {/* A full-screen modal takes the app's view out of the window, so the app's insets stop turning with it. */}
          <SafeAreaProvider>
            <Animated.View
              style={[styles.fill, SLIDES_INSIDE && { transform: [{ translateY: slide }] }]}
              collapsable={false}
              importantForAccessibility={unnamed ? 'no-hide-descendants' : 'auto'}
              onAccessibilityEscape={close}
            >
              <Screen
                style={styles.page}
                contentStyle={beside ? { ...styles.sheet, ...styles.sheetBeside } : styles.sheet}
                scroll={false}
              >
                <View style={styles.sheetHeading}>
                  <Text
                    ref={heading}
                    size={tokens.typeTitleDialog.size}
                    weight="bold"
                    accessibilityRole="header"
                    style={beside ? styles.titleBeside : undefined}
                    numberOfLines={beside ? 1 : undefined}
                  >
                    {label}
                  </Text>
                  {beside && searchField}
                  <Pressable
                    style={styles.close}
                    onPress={close}
                    accessibilityRole="button"
                    testID={`${testID}.close`}
                  >
                    <Text size={tokens.typeButton.size} weight="semibold" style={styles.accentText}>
                      {t('countryPicker.close')}
                    </Text>
                  </Pressable>
                </View>
                {!beside && searchField}
                <FlatList
                  data={shown}
                  keyExtractor={(choice) => choice.code}
                  windowSize={listFilling ? 1 : undefined}
                  keyboardShouldPersistTaps="handled"
                  // The modal is its own window, so on iOS only the list's own inset lifts its last row above the keys.
                  automaticallyAdjustKeyboardInsets={LIFT.adjustScrollInsets}
                  renderItem={({ item }) => (
                    <Pressable
                      style={[styles.option, item.code === value && styles.optionChosen]}
                      onPress={() => choose(item.code)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: item.code === value }}
                      nativeID={PICKER_CHOICE}
                      testID={`${testID}.${item.code}`}
                    >
                      <Text size={CONTROL_TEXT_SIZE} style={styles.optionName}>
                        {item.name}
                      </Text>
                      {item.code === value && (
                        <Text
                          size={tokens.typeButton.size}
                          weight="semibold"
                          style={styles.accentText}
                          accessible={false}
                          accessibilityElementsHidden
                          importantForAccessibility="no-hide-descendants"
                        >
                          ✓
                        </Text>
                      )}
                    </Pressable>
                  )}
                />
              </Screen>
            </Animated.View>
          </SafeAreaProvider>
        </EscapeAsBack>
      </Modal>
    </>
  );
}

// TalkBack reads a window still sliding in as a second app on the screen, so on Android the menu slides inside a window already in place (qa #42888).
const SLIDES_INSIDE = Platform.OS === 'android';

// Android's own window slide: config_shortAnimTime, accelerate-decelerate.
const RISE_EASING = Easing.inOut(Easing.sin);

/** Whether the menu's window is up, and how far its menu has risen in it, 1 in place; on iOS the window slides itself. */
function usePickerRise(
  shown: boolean,
  reduced: boolean,
  windowRef: RefObject<EscapeAsBackHandle | null>,
  earlyClose: boolean,
) {
  const [windowUp, setWindowUp] = useState(false);
  const [rise] = useState(() => new Animated.Value(SLIDES_INSIDE ? 0 : 1));
  if (!SLIDES_INSIDE && !shown && windowUp) setWindowUp(false);

  useEffect(() => {
    if (!SLIDES_INSIDE || !windowUp) return;
    const duration = reduced || (!shown && earlyClose) ? 0 : WINDOW_ARRIVES_MS;
    const motion = Animated.timing(rise, {
      toValue: shown ? 1 : 0,
      duration,
      easing: RISE_EASING,
      useNativeDriver: true,
    });
    motion.start();
    if (shown) return () => motion.stop();
    // Android can lose a native animation's end, so the window goes on a timer of its own.
    let current = true;
    const takeDown = () => {
      if (current) setWindowUp(false);
    };
    const gone = setTimeout(() => {
      // A window that goes during an edge swipe takes the swipe's Back with it (sc-199003).
      const swipe = windowRef.current?.untilSwipeEnds?.();
      if (swipe == null) takeDown();
      else void swipe.then(takeDown, takeDown);
    }, duration);

    return () => {
      current = false;
      motion.stop();
      clearTimeout(gone);
    };
  }, [windowUp, shown, reduced, rise, windowRef, earlyClose]);

  return {
    windowUp,
    rise,
    // A Back taken before the window showed has closed the menu already (sc-43145).
    risen: () => {
      if (shown) setWindowUp(true);
    },
  };
}

/** While the menu opens under TalkBack, the list draws only the rows in sight: Country, still adding rows below as focus moved to its title, had TalkBack draw its focus there and say nothing (qa2 #43597). Rows out of sight follow `SETTLED_MS` after the title takes focus. */
function useListFilling(reader: boolean, up: boolean, revealed: boolean): boolean {
  const [filled, setFilled] = useState(false);
  if (!up && filled) setFilled(false);

  useEffect(() => {
    if (!reader || !revealed || filled) return;
    const fill = setTimeout(() => setFilled(true), SETTLED_MS);

    return () => clearTimeout(fill);
  }, [reader, revealed, filled]);

  return reader && !filled;
}

function Chevron() {
  return (
    <Svg
      width={COUNTRY_FIELD.chevron}
      height={COUNTRY_FIELD.chevron}
      viewBox="0 0 24 24"
      fill="none"
    >
      <Path
        d="m6 9 6 6 6-6"
        stroke={tokens.colorInkSecondary}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: tokens.sizeHitPhonePrimary,
    paddingVertical: tokens.spaceSm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: COUNTRY_FIELD.gap,
    paddingHorizontal: COUNTRY_FIELD.paddingHorizontal,
    borderWidth: COUNTRY_FIELD.borderWidth,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
  },
  fieldReadOnly: { backgroundColor: tokens.colorNeutralFill },
  fieldCompact: { minHeight: 56 },
  fieldWrong: { borderColor: tokens.colorBroken },
  value: { flex: 1, color: tokens.colorInk },
  // A growing value in a field with no width of its own takes the whole row on Android.
  // Text's base style shrinks (flexShrink: 1) and flex: 0 does not undo that: without this the dial code is cut to the flag.
  valueCompact: { flex: 0, flexShrink: 0 },
  placeholder: { flex: 1, color: tokens.colorInkSecondary },
  fill: { flex: 1 },
  page: { backgroundColor: tokens.colorPage },
  sheet: { flex: 1, gap: tokens.spaceLg, padding: tokens.space3xl },
  sheetBeside: { paddingVertical: tokens.spaceLg, gap: tokens.spaceSm },
  sheetHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleBeside: { flexShrink: 1 },
  close: { minHeight: tokens.sizeHit, justifyContent: 'center', paddingHorizontal: tokens.spaceSm },
  accentText: { color: tokens.colorAccentText },
  search: {
    minHeight: tokens.sizeHitPhonePrimary,
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
    color: tokens.colorInk,
    fontSize: CONTROL_TEXT_SIZE,
  },
  searchBeside: { flex: 1, marginHorizontal: tokens.spaceLg },
  option: {
    minHeight: tokens.sizeHitPhonePrimary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colorInsetBorder,
  },
  optionChosen: { backgroundColor: tokens.colorAccentTint },
  optionName: { flex: 1 },
});
