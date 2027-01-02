import { callingCode, countryChoices } from '@soirely/domain';
import { type ReactNode, type Ref, type RefObject, useMemo, useRef, useState } from 'react';
import {
  type StyleProp,
  StyleSheet,
  type TextInputInstance,
  type TextInputProps,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { TextField } from '../../components/Field.tsx';
import { ListPicker } from '../../components/ListPicker.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { NOTE_SHORTEST, NOTE_TALLEST } from '../../kit/noteBox.ts';
import { tokens } from '../../theme/tokens.ts';
import { Helper, KitMark, type KitGlyph, LOOK, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import {
  Mark,
  PillWords,
  type StageGlyph,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { WholeLine, Wording } from '../WholeLine.tsx';
import type { Jewel } from '../overviewStages/overviewStagesTokens.ts';
import { useSpeech } from './AddingGuestsSpeech.tsx';
import { type Guidance, useGuidance } from './AddingGuestsTip.tsx';

export const QUIET = '#D7D7DF';

/** Kept a view of its own: with its background beside what it holds, Android's Tab reads the whole card as one row. */
export function Card({
  children,
  wrong = false,
  style,
  ref,
  testID,
}: {
  children: ReactNode;
  ref?: Ref<ViewInstance> | undefined;
  wrong?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View
      ref={ref}
      collapsable={false}
      style={[styles.card, wrong && styles.cardWrong, style]}
      testID={testID}
    >
      {children}
    </View>
  );
}

const BUTTON = {
  main: { ink: tokens.colorInkOnDark },
  tint: { ink: tokens.colorAccent },
  off: { ink: tokens.colorInkSecondary },
} as const;

/** Grows and wraps with its words, where the kit's own button keeps one line. */
export function WideButton({
  label,
  kind,
  sending = false,
  disabled = false,
  glyph,
  hugs = false,
  onPress,
  spoken = label,
  hint,
  style,
  ref,
  testID,
}: {
  label: string;
  kind: keyof typeof BUTTON;
  sending?: boolean;
  disabled?: boolean;
  glyph?: KitGlyph;
  hugs?: boolean;
  onPress: () => void;
  spoken?: string;
  hint?: string | undefined;
  style?: StyleProp<ViewStyle>;
  ref?: RefObject<ViewInstance | null> | undefined;
  testID: string;
}) {
  const { ink } = BUTTON[kind];
  const off = disabled || kind === 'off' || sending;
  const mark = useMarkSize(18);
  const stacked = useStacked();

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.button,
        hugs && styles.buttonHugs,
        kind === 'main' && jewelled('violet', 18),
        kind === 'tint' && styles.buttonTint,
        kind === 'off' && styles.buttonOff,
        (sending || pressed) && styles.sending,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={hint}
      accessibilityState={{ disabled: off, busy: sending }}
      testID={testID}
    >
      {glyph != null && <KitMark name={glyph} size={mark} ink={ink} weight={2.2} />}
      {stacked && glyph == null && !hugs ? (
        <WholeLine
          {...{ size: 16, line: 1.25, weight: 'semibold', ink }}
          centred
          accessible={false}
          style={styles.buttonWhole}
        >
          {label}
        </WholeLine>
      ) : (
        <PillWords size={16} line={1.25} weight="semibold" ink={ink} style={styles.buttonWords}>
          {label}
        </PillWords>
      )}
    </Pressable>
  );
}

export function LinkButton({
  label,
  spoken = label,
  glyph,
  busy = false,
  onPress,
  style,
  testID,
}: {
  label: string;
  spoken?: string;
  glyph?: StageGlyph;
  busy?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const mark = useMarkSize(16);

  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      hitSlop={8}
      style={({ pressed }) => [
        styles.link,
        busy && styles.sending,
        style,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled: busy, busy }}
      testID={testID}
    >
      <PillWords size={15} weight="semibold" ink={tokens.colorAccent}>
        {label}
      </PillWords>
      {glyph != null && <Mark name={glyph} size={mark} ink={tokens.colorAccent} weight={2.4} />}
    </Pressable>
  );
}

/** Drawn only: the row's heading says it. */
export function StatePill({ jewel, words }: { jewel: Jewel; words: string }) {
  const mark = useMarkSize(14);

  return (
    <View
      style={[styles.statePill, jewelled(jewel, 4)]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Mark name="warn" size={mark} ink={tokens.colorInkOnDark} weight={2.4} />
      <PillWords
        size={13}
        line={1.25}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        style={styles.shrink}
      >
        {words}
      </PillWords>
    </View>
  );
}

export function Checkbox({
  on,
  label,
  spoken,
  locked = false,
  onPress,
  testID,
}: {
  on: boolean;
  label: string;
  spoken: string;
  locked?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={locked}
      style={({ pressed }) => [styles.check, pressed && styles.pressed]}
      accessibilityRole="checkbox"
      accessibilityLabel={spoken}
      accessibilityState={{ checked: on, disabled: locked }}
      testID={testID}
    >
      <TickBox on={on} locked={locked} />
      <Words
        size={16}
        weight="semibold"
        ink={locked ? tokens.colorInkSecondary : tokens.colorInk}
        style={styles.shrink}
      >
        {label}
      </Words>
    </Pressable>
  );
}

export function TickBox({ on, locked = false }: { on: boolean; locked?: boolean }) {
  const side = useMarkSize(22);

  return (
    <View
      style={[
        styles.tick,
        { width: side, height: side },
        on ? styles.tickOn : locked && styles.tickLocked,
      ]}
    >
      {on && (
        <KitMark
          name="tick"
          size={Math.round(side * 0.6)}
          ink={tokens.colorInkOnDark}
          weight={3.2}
        />
      )}
    </View>
  );
}

/** At the accessibility sizes the reason runs on under its mark, which would otherwise take a column of its own. */
export function ErrorLine({ words }: { words: string }) {
  const mark = useMarkSize(15);
  const stacked = useStacked();
  if (stacked)
    return (
      <Words
        size={13}
        weight="semibold"
        ink={tokens.colorBrokenText}
        accessible
        accessibilityLabel={words}
      >
        <Mark name="warn" size={mark} ink={tokens.colorBrokenText} weight={2.4} />
        {` ${words}`}
      </Words>
    );

  return (
    <View style={styles.error}>
      <View style={styles.errorMark}>
        <Mark name="warn" size={mark} ink={tokens.colorBrokenText} weight={2.4} />
      </View>
      <Words
        size={13}
        weight="semibold"
        ink={tokens.colorBrokenText}
        accessible
        style={styles.shrink}
      >
        {words}
      </Words>
    </View>
  );
}

/** One view reports a field's focus: its whole block, or its box alone at the accessibility sizes. */
export const UNWATCHED = { onFocus: undefined, onBlur: undefined, onLayout: undefined };

export function Labelled({
  label,
  required = false,
  error = null,
  typed,
  help,
  guidance,
  counter,
  under,
  raised = false,
  place = '',
  blockRef,
  children,
}: {
  label: string;
  /** Whose field it is, after its label. */
  place?: string;
  blockRef?: RefObject<ViewInstance | null>;
  required?: boolean;
  error?: string | null;
  /** What the field holds: its line is read out once the typing stops. */
  typed?: string;
  help?: string | null;
  /** In place of `help`: a line where it fits on one, and otherwise behind a mark at the label. */
  guidance?: Guidance;
  counter?: string | null;
  /** Against the box's lower edge, with room of its own to touch. */
  under?: ReactNode;
  /** Over the field that follows, while something hangs from this one. */
  raised?: boolean;
  children: ReactNode;
}) {
  const { t } = useSpeech();
  const own = useRef<ViewInstance>(null);
  const field = blockRef ?? own;
  const stacked = useStacked();
  const watch = useFocusedFieldWatch(field);
  const guided = useGuidance(guidance ?? null);
  const line = guided.help ?? help;
  useReadOut(error, { quietAtMount: true, afterTyping: typed });

  return (
    <View
      ref={field}
      {...watch}
      {...(stacked && UNWATCHED)}
      style={[styles.labelled, raised && styles.raised]}
    >
      <View style={styles.labelRow}>
        <Wording size={15} weight="semibold" style={stacked ? styles.growsWhole : styles.shrink}>
          {label + place}
        </Wording>
        {guided.mark != null && <View style={styles.markRoom}>{guided.mark}</View>}
        {required && (
          <View style={styles.required}>
            <PillWords size={12.5} line={1.2} weight="semibold" ink={tokens.colorInkSecondary}>
              {t('sso.requiredWord')}
            </PillWords>
          </View>
        )}
      </View>
      {children}
      {error != null && <ErrorLine words={error} />}
      {(line != null || counter != null) && (
        <View style={styles.helpRow}>
          <View style={stacked ? styles.growsWhole : styles.shrink}>
            {line != null && <Helper whole>{line}</Helper>}
          </View>
          {counter != null && <Counter words={counter} />}
        </View>
      )}
      {guided.tip}
      {under}
    </View>
  );
}

export function Counter({ words }: { words: string }) {
  return (
    <Words
      size={13}
      line={1.4}
      ink={tokens.colorInkSecondary}
      figures
      accessible
      style={styles.counter}
    >
      {words}
    </Words>
  );
}

/** As tall as its lines, all of them in sight, and Return still ends it. */
const WRAPS = { grows: true, scrollEnabled: false, submitBehavior: 'blurAndSubmit' } as const;

export function Box({
  label,
  required = false,
  error = null,
  isName = false,
  fieldRef,
  onChangeText,
  onFocus,
  onBlur,
  testID,
  ...rest
}: Pick<
  TextInputProps,
  | 'value'
  | 'onChangeText'
  | 'onFocus'
  | 'onBlur'
  | 'placeholder'
  | 'keyboardType'
  | 'autoCapitalize'
  | 'autoCorrect'
  | 'multiline'
  | 'accessibilityLabelledBy'
> & {
  label: string;
  required?: boolean;
  error?: string | null;
  /** Read whole at the accessibility sizes, however many lines it takes. */
  isName?: boolean;
  fieldRef?: RefObject<TextInputInstance | null>;
  testID: string;
}) {
  const { t } = useSpeech();
  const hint = [required ? t('sso.requiredWord') : null, error].filter((part) => part != null);
  const box = useRef<ViewInstance>(null);
  // With its label and its reason a field can be taller than the room over the keys, and the reason's end would then be kept in view, not what is typed.
  const watch = useFocusedFieldWatch(box);
  const stacked = useStacked();
  const [typing, setTyping] = useState(false);
  const [wraps, setWraps] = useState(stacked);
  // An iPhone's field for one line is another view than its field for many: as the text size changes, the one being typed in stays until it is left.
  if (!typing && wraps !== stacked) setWraps(stacked);

  return (
    <View ref={box} {...watch} {...(!stacked && UNWATCHED)}>
      <TextField
        {...rest}
        {...(isName && wraps && WRAPS)}
        onFocus={(event) => {
          setTyping(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setTyping(false);
          onBlur?.(event);
        }}
        onChangeText={(typed) => onChangeText?.(isName ? typed.replace(/[\r\n]+/gu, ' ') : typed)}
        ref={fieldRef}
        wrong={error != null}
        placeholderTextColor={tokens.colorInkSecondary}
        {...(rest.multiline ? {} : { returnKeyType: 'done' })}
        accessibilityLabel={label}
        {...(hint.length === 0 ? {} : { accessibilityHint: hint.join('. ') })}
        style={[styles.box, rest.multiline && styles.boxNote, error != null && styles.boxWrong]}
        testID={testID}
      />
    </View>
  );
}

/** The country's code beside the number, over it once the two no longer fit on one line. */
export function NumberFields({
  label,
  country,
  number,
  error = null,
  fieldRef,
  rowRef,
  onCountry,
  onNumber,
  onLeft,
  testID,
}: {
  label: string;
  country: string;
  number: string;
  error?: string | null;
  fieldRef?: RefObject<TextInputInstance | null>;
  rowRef?: RefObject<ViewInstance | null>;
  onCountry: (code: string) => void;
  onNumber: (typed: string) => void;
  onLeft?: () => void;
  testID: string;
}) {
  const { t, language } = useSpeech();
  const chevron = useMarkSize(17);
  const scale = useTextScale();
  const [room, setRoom] = useState(0);
  const [codeWide, setCodeWide] = useState(0);
  const under = room > 0 && codeWide + 8 + NUMBER_ROOM * scale > room;
  const choices = useMemo(() => dialled(language), [language]);

  return (
    <View
      {...(rowRef == null ? {} : { ref: rowRef })}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
      style={[styles.numberRow, under && styles.numberUnder]}
    >
      <View
        onLayout={(event) => setCodeWide(event.nativeEvent.layout.width)}
        style={[styles.country, error != null && styles.boxWrong]}
      >
        <View
          style={styles.countryDrawn}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Words size={17} line={1.2}>
            {callingCode(country) ?? country}
          </Words>
          <Mark name="down" size={chevron} ink={tokens.colorInkSecondary} weight={2.2} />
        </View>
        {/* The app's own country list under the board's box; at no opacity iOS would neither press nor read it. */}
        <View style={styles.countryPress}>
          <ListPicker
            label={t('verifyPhone.countryLabel')}
            searchLabel={t('countryPicker.search')}
            choices={choices}
            value={country}
            onChange={onCountry}
            shown={callingCode(country) ?? country}
            wrong={error != null}
            line={error}
            testID={`${testID}.country`}
          />
        </View>
      </View>
      <View style={under ? undefined : styles.number}>
        <Box
          label={label}
          value={number}
          onChangeText={onNumber}
          keyboardType="phone-pad"
          error={error}
          {...(fieldRef == null ? {} : { fieldRef })}
          {...(onLeft == null ? {} : { onBlur: onLeft })}
          testID={`${testID}.number`}
        />
      </View>
    </View>
  );
}

const NUMBER_ROOM = 150;

function dialled(language: string) {
  return countryChoices(language).flatMap(({ code, name }) => {
    const dial = callingCode(code);

    return dial == null ? [] : [{ code, name: `${dial} ${name}` }];
  });
}

export function Round({
  glyph,
  label,
  off,
  onPress,
  testID,
}: {
  glyph: 'plus' | 'minus';
  label: string;
  off: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <Mark
        name={glyph}
        size={19}
        ink={off ? tokens.colorInkTertiary : tokens.colorAccent}
        weight={2.2}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  shrink: { flexShrink: 1, minWidth: 0 },
  card: {
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderRadius: LOOK.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  cardWrong: { borderWidth: 1.5, borderColor: tokens.colorBroken },
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 24,
  },
  buttonHugs: { alignSelf: 'flex-start' },
  buttonTint: { backgroundColor: tokens.colorAccentTint },
  buttonOff: { backgroundColor: LOOK.soft },
  sending: { opacity: 0.72 },
  buttonWords: { flexShrink: 1, textAlign: 'center' },
  buttonWhole: { flex: 1 },
  link: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  statePill: {
    minHeight: 24,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 7,
    paddingRight: 9,
    paddingVertical: 3,
    borderRadius: 12,
  },
  check: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tick: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: tokens.colorFieldBorder,
    borderRadius: 6,
    backgroundColor: tokens.colorCard,
  },
  tickOn: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccent },
  tickLocked: { borderColor: '#C6C6D0' },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, paddingTop: 1 },
  errorMark: { paddingTop: 1 },
  labelled: { gap: 6 },
  raised: { zIndex: 2 },
  helpRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  growsWhole: { flexGrow: 1, flexShrink: 0, maxWidth: '100%' },
  counter: { marginLeft: 'auto' },
  /** Takes up what the label row has to spare, so the mark stands by its label. */
  markRoom: { flexGrow: 1, alignItems: 'flex-start' },
  labelRow: {
    minHeight: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
    rowGap: 4,
  },
  required: {
    minHeight: 22,
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: 11,
    backgroundColor: tokens.colorInset,
  },
  box: { minHeight: 48 },
  boxNote: {
    minHeight: NOTE_SHORTEST,
    maxHeight: NOTE_TALLEST,
    paddingVertical: 12,
    lineHeight: 22,
    textAlignVertical: 'top',
  },
  boxWrong: { borderWidth: 1.5, borderColor: tokens.colorBroken },
  numberRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  numberUnder: { flexDirection: 'column', flexWrap: 'nowrap' },
  number: { flexGrow: 1, flexShrink: 1, flexBasis: 150 },
  country: {
    alignSelf: 'flex-start',
    minHeight: 48,
    justifyContent: 'center',
    paddingLeft: 12,
    paddingRight: 8,
    borderWidth: 1,
    borderColor: tokens.colorFieldBorder,
    borderRadius: tokens.radiusField,
    backgroundColor: tokens.colorCard,
  },
  countryDrawn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  countryPress: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
    opacity: 0.02,
  },
  round: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: tokens.colorAccentTint,
  },
});
