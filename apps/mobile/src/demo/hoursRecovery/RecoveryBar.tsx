import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useSendingWords } from '../../components/ReadOut.tsx';
import { TurningMark } from '../../components/Summary.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { MeasuredWords } from '../../components/Title.tsx';
import { sendingName } from '../../kit/readOut.ts';
import { buttonWidth, headerForm } from '../../layout/focusedHeader.ts';
import { useBoldText } from '../../theme/boldText.ts';
import { tokens } from '../../theme/tokens.ts';
import { GradientFill } from './RecoveryControls.tsx';
import { LOOK } from './recoveryLook.ts';

export interface BarVerb {
  label: string;
  on: boolean;
  busy?: boolean;
  /** Its words while busy, read out once as the press is sent. */
  busyLabel?: string;
  onPress: () => void;
  testID: string;
}

const WORDS = 17;
const VERB = 15;
const BUSY_MARK = 14;
const MAX_SCALE = 2.5;

/** FocusNav's three forms, so every word stays whole, with the verb as the boards' pill and no rule under it. */
export function RecoveryBar({
  title,
  titleRef,
  cancel,
  verb,
}: {
  title: string;
  titleRef: RefObject<TextHandle | null>;
  cancel: { label: string; waits: boolean; onPress: () => void; testID: string } | null;
  verb: BarVerb;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const bold = useBoldText();
  const [width, setWidth] = useState(0);
  const [measured, setMeasured] = useState<Readonly<Record<string, number>>>({});
  const busy = verb.busy === true;
  const verbWords = busy ? (verb.busyLabel ?? verb.label) : verb.label;
  const cancelWords = cancel?.label ?? t('frame.cancel');
  useSendingWords(busy ? verb.busyLabel : undefined);

  const words = title.split(/\s+/u);
  const groups = [
    { weight: 'regular', size: WORDS, texts: [cancelWords] },
    { weight: 'semibold', size: VERB, texts: [verb.label, verb.busyLabel ?? verb.label] },
    { weight: 'bold', size: WORDS, texts: [...words, title] },
  ] as const;
  const keyOf = (weight: string, text: string) => `${weight}|${fontScale}|${bold}|${text}`;
  const widthOf = (weight: string, text: string) => measured[keyOf(weight, text)] ?? 0;
  const known =
    width > 0 &&
    groups.every(({ weight, texts }) => texts.every((text) => widthOf(weight, text) > 0));
  const widths = words.map((word) => widthOf('bold', word));
  const whole = widthOf('bold', title);
  const space =
    words.length > 1
      ? (whole - widths.reduce((sum, word) => sum + word, 0)) / (words.length - 1)
      : 0;
  const left = cancel == null ? tokens.sizeHit : buttonWidth(widthOf('regular', cancelWords));
  const right =
    widthOf('semibold', verbWords) +
    2 * tokens.spaceXl +
    tokens.spaceLg +
    (busy ? BUSY_MARK + tokens.spaceXs : 0);
  const { form } = known
    ? headerForm({ width, lefts: [left], verb: right, words: widths, space })
    : { form: 'row' as const };
  const widest = Math.max(left, right);
  const centred = known && whole + 2 * widest + 2 * tokens.spaceSm <= width;
  const sides = centred ? { minWidth: widest } : undefined;

  const cancelSide = (
    <View style={sides}>
      {cancel != null && (
        <Pressable
          style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
          onPress={cancel.onPress}
          disabled={cancel.waits}
          accessibilityRole="button"
          accessibilityLabel={cancel.label}
          accessibilityState={{ disabled: cancel.waits }}
          testID={cancel.testID}
        >
          <Text
            size={WORDS}
            accessible={false}
            maxFontSizeMultiplier={MAX_SCALE}
            style={cancel.waits ? styles.waits : styles.accent}
          >
            {cancel.label}
          </Text>
        </Pressable>
      )}
    </View>
  );
  const verbSide = (
    <View style={[styles.verbSide, sides]}>
      <Pressable
        style={({ pressed }) => [styles.verb, pressed && styles.pressed]}
        onPress={verb.on ? verb.onPress : undefined}
        disabled={!verb.on}
        accessibilityRole="button"
        accessibilityLabel={sendingName(Platform.OS, verb.label, busy ? verb.busyLabel : undefined)}
        accessibilityState={{ disabled: !verb.on, busy }}
        testID={verb.testID}
      >
        <View style={[styles.pill, !verb.on && styles.pillOff]}>
          {verb.on && <GradientFill gradient={LOOK.primary} radius={PILL_RADIUS} />}
          {busy && <TurningMark side={BUSY_MARK} />}
          <Text
            size={VERB}
            weight="semibold"
            accessible={false}
            maxFontSizeMultiplier={MAX_SCALE}
            style={verb.on ? styles.onGradient : styles.secondary}
          >
            {verbWords}
          </Text>
        </View>
      </Pressable>
    </View>
  );
  const heading = (
    <Text
      ref={titleRef}
      size={WORDS}
      weight="bold"
      maxFontSizeMultiplier={MAX_SCALE}
      accessibilityRole="header"
      style={form === 'row' && styles.centred}
    >
      {title}
    </Text>
  );

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      testID={`recovery.bar.${form}`}
    >
      {groups.map(({ weight, size, texts }) => (
        <MeasuredWords
          key={weight}
          words={texts.filter((text) => measured[keyOf(weight, text)] == null)}
          size={size}
          weight={weight}
          maxFontSizeMultiplier={MAX_SCALE}
          onWidth={(text, value) =>
            setMeasured((now) => ({ ...now, [keyOf(weight, text)]: value }))
          }
        />
      ))}
      {form === 'row' ? (
        <View style={styles.row}>
          {cancelSide}
          <View style={styles.slot} pointerEvents="none">
            {heading}
          </View>
          {verbSide}
        </View>
      ) : (
        <>
          <View style={[styles.row, styles.apart]}>
            {cancelSide}
            {form === 'under' && verbSide}
          </View>
          <View style={styles.titleRow} pointerEvents="none">
            {heading}
          </View>
          {form === 'stacked' && <View style={[styles.row, styles.end]}>{verbSide}</View>}
        </>
      )}
    </View>
  );
}

const PILL_RADIUS = tokens.radiusPill;

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spaceSm,
  },
  apart: { justifyContent: 'space-between' },
  end: { justifyContent: 'flex-end' },
  slot: { flex: 1, minWidth: 0, marginHorizontal: tokens.spaceXxs, alignItems: 'center' },
  centred: { textAlign: 'center' },
  titleRow: { paddingHorizontal: tokens.spaceXxl, paddingBottom: tokens.spaceSm },
  cancel: {
    minHeight: tokens.sizeHit,
    minWidth: tokens.sizeHit,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
  },
  verbSide: { alignItems: 'flex-end' },
  verb: { minHeight: tokens.sizeHit, justifyContent: 'center', paddingRight: tokens.spaceLg },
  pill: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: PILL_RADIUS,
    backgroundColor: LOOK.primary[0],
  },
  pillOff: { backgroundColor: LOOK.verbOff },
  onGradient: { color: LOOK.onGradient },
  secondary: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
  waits: { color: tokens.colorInkTertiary },
  pressed: { opacity: tokens.opacityPressed },
});
