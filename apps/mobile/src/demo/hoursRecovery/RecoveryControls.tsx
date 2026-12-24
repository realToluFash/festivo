import { type ComponentProps, type ReactNode, type Ref, useId, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Hidden } from '../../components/Cover.tsx';
import { Glyph } from '../../components/Glyph.tsx';
import { useReadOut } from '../../components/ReadOut.tsx';
import { useFocusOnAnswer } from '../../components/Screen.tsx';
import { GrownWords } from '../../components/Title.tsx';
import { useMarkSide } from '../../components/markSide.ts';
import { useAccessibilitySizes } from '../../layout/useLayout.ts';
import { tokens } from '../../theme/tokens.ts';
import { type Gradient, LOOK } from './recoveryLook.ts';

export function GradientFill({
  gradient: [from, to],
  radius,
}: {
  gradient: Gradient;
  radius: number;
}) {
  const own = useId().replace(/[^a-z0-9]/giu, '');

  return (
    <Hidden>
      <View style={[styles.fill, { borderRadius: radius }]}>
        <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id={`${own}run`} x1="0" y1="0" x2="1" y2="0.3">
              <Stop offset="0" stopColor={from} />
              <Stop offset="1" stopColor={to} />
            </LinearGradient>
            <RadialGradient id={`${own}glow`} cx="0%" cy="0%" r="80%" rx="80%" ry="130%">
              <Stop offset="0" stopColor={LOOK.onGradient} stopOpacity={0.22} />
              <Stop offset="0.6" stopColor={LOOK.onGradient} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100" height="100" fill={`url(#${own}run)`} />
          <Rect width="100" height="100" fill={`url(#${own}glow)`} />
        </Svg>
      </View>
    </Hidden>
  );
}

/** Words that step down at the largest text rather than break inside a word. */
export function SheetWords(props: Omit<ComponentProps<typeof GrownWords>, 'room'>) {
  const [room, setRoom] = useState(0);

  return (
    <View style={styles.room} onLayout={(event) => setRoom(event.nativeEvent.layout.width)}>
      <GrownWords {...props} room={room} />
    </View>
  );
}

const NOTICES = {
  attention: { gradient: LOOK.attention, glyph: 'warn' },
  done: { gradient: LOOK.done, glyph: 'tick' },
  broken: { gradient: LOOK.broken, glyph: 'x' },
  denied: { gradient: LOOK.denied, glyph: 'lock' },
} as const;

export type NoticeLook = keyof typeof NOTICES;

/** The shared Notice's reading and focus, in the sheet's own look. */
export function SheetNotice({
  look,
  words,
  interrupts = false,
  answer,
  takesFocus = false,
}: {
  look: NoticeLook;
  words: string;
  interrupts?: boolean;
  /** Read out again with each new answer. */
  answer?: number;
  /** The answer takes screen reader focus to the words, which focus reads. */
  takesFocus?: boolean;
}) {
  const { gradient, glyph } = NOTICES[look];
  const markSide = useMarkSide(36, 2);
  const glyphSide = useMarkSide(20, 2).width;
  const markAbove = useAccessibilitySizes();
  useReadOut(takesFocus ? null : words, { answer, interrupts });
  const { shown, read } = useFocusOnAnswer(takesFocus ? answer : undefined);

  return (
    <View
      ref={shown}
      style={[
        styles.notice,
        { backgroundColor: gradient[0], shadowColor: gradient[0] },
        markAbove && styles.markAbove,
      ]}
    >
      <GradientFill gradient={gradient} radius={tokens.radiusCardPhone} />
      <View
        style={[styles.mark, markSide]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Glyph name={glyph} size={glyphSide} ink={LOOK.onGradient} weight={2.2} />
      </View>
      <View ref={read} style={markAbove ? styles.wordsBelow : styles.words} accessible>
        <SheetWords
          size={tokens.typeBodyPhone.size}
          weight="semibold"
          wholeLines={1.4}
          style={styles.onGradient}
        >
          {words}
        </SheetWords>
      </View>
    </View>
  );
}

/** `busy` keeps its look and its words, as the turning line above it says what runs. */
export function SheetButton({
  label,
  second = false,
  busy = false,
  off = false,
  onPress,
  ref,
  testID,
}: {
  label: string;
  second?: boolean;
  busy?: boolean;
  off?: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance> | undefined;
  testID?: string | undefined;
}) {
  return (
    <Pressable
      ref={ref}
      style={({ pressed }) => [
        styles.button,
        second ? styles.second : styles.primary,
        off && styles.off,
        pressed && !busy && styles.pressed,
      ]}
      onPress={busy ? undefined : onPress}
      disabled={off || undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy || off, busy }}
      testID={testID}
    >
      {!second && !off && <GradientFill gradient={LOOK.primary} radius={BUTTON_RADIUS} />}
      <SheetWords
        size={16}
        weight="semibold"
        accessible={false}
        style={[
          styles.label,
          off ? styles.secondary : second ? styles.secondLabel : styles.onGradient,
        ]}
      >
        {label}
      </SheetWords>
    </Pressable>
  );
}

export function ClockTile() {
  const side = useMarkSide(28, 2);
  const glyphSide = useMarkSide(15, 2).width;

  return (
    <View
      style={[styles.tile, side]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Glyph name="clock" size={glyphSide} ink={LOOK.onGradient} weight={2.1} />
    </View>
  );
}

export function SheetCard({
  reads = false,
  children,
  ref,
  testID,
}: {
  /** Rows to read, which carry their own padding. */
  reads?: boolean;
  children: ReactNode;
  ref?: Ref<ViewInstance>;
  testID: string;
}) {
  return (
    <View ref={ref} style={[styles.card, reads && styles.cardReads]} testID={testID}>
      {children}
    </View>
  );
}

const BUTTON_RADIUS = 24;

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: 'hidden' },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spacePillEnd,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 5 },
  },
  markAbove: { flexDirection: 'column' },
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: LOOK.onGradientTile,
  },
  words: { flex: 1, minWidth: 0, minHeight: 36, justifyContent: 'center' },
  wordsBelow: { alignSelf: 'stretch' },
  onGradient: { color: LOOK.onGradient },
  secondary: { color: tokens.colorInkSecondary },
  button: {
    minHeight: tokens.sizeHitPhonePrimary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXxl,
    borderRadius: BUTTON_RADIUS,
  },
  primary: {
    backgroundColor: LOOK.primary[0],
    shadowColor: LOOK.primary[0],
    shadowOpacity: 0.3,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 5 },
  },
  second: { backgroundColor: tokens.colorAccentTint },
  secondLabel: { color: tokens.colorAccentText },
  off: { backgroundColor: LOOK.verbOff, shadowOpacity: 0 },
  room: { alignSelf: 'stretch' },
  label: { textAlign: 'center' },
  pressed: { opacity: tokens.opacityPressed },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.radiusSmall,
    backgroundColor: LOOK.clockTile,
  },
  card: {
    paddingTop: tokens.spacePillEnd,
    paddingBottom: tokens.spaceXs,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: tokens.radiusCardPhone,
    borderWidth: 1,
    borderColor: tokens.colorNeutralFill,
    backgroundColor: tokens.colorCard,
    ...tokens.elevationNative.card.ios,
    elevation: tokens.elevationNative.card.android.elevation,
  },
  cardReads: { paddingTop: tokens.spaceXxs, paddingBottom: tokens.spaceXxs },
});
