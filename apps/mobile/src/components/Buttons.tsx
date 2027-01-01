import { type ReactNode, type Ref, createContext, useContext, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';

import { sendingName } from '../kit/readOut.ts';
import { tokens } from '../theme/tokens.ts';
import { CONTROL_TEXT_SIZE } from './Field.tsx';
import { controlTaken, controlTakenThen } from './focusedField.ts';
import { useOneHeight } from './OneHeight.tsx';
import { Text } from './Text.tsx';
import { GrownWords } from './Title.tsx';

const PressFade = Animated.createAnimatedComponent(Pressable);

const SECONDARY_SIDES = 2 * tokens.spaceXl + 2;

/** A pressed button drops to `opacityPressed` and comes back, in `motionFast`, on the native driver. */
function usePressFade() {
  const [opacity] = useState(() => new Animated.Value(1));
  const to = (value: number) => () =>
    Animated.timing(opacity, {
      toValue: value,
      duration: tokens.motionFast,
      useNativeDriver: true,
    }).start();

  return { opacity, onPressIn: to(tokens.opacityPressed), onPressOut: to(1) };
}

/** Loading changes the words, never a bare spinner; `off` is for a lock the person is told about. */
export function PrimaryButton({
  label,
  busyLabel,
  onPress,
  busy = false,
  off = false,
  paired = false,
  grow = false,
  accessibilityLabel,
  accessibilityHint,
  ref,
  onFocus,
  onBlur,
  testID,
}: {
  label: string;
  /** Shown while busy; the caller reads them out (useSendingWords), as TalkBack is not told them (sc-162335). */
  busyLabel?: string | undefined;
  onPress: () => void;
  busy?: boolean;
  off?: boolean;
  /** Beside a paired secondary, both labels at the phone primary's 15 (SignedInHome.dc). */
  paired?: boolean;
  /** Fills its line once a wrapping row breaks. */
  grow?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string | undefined;
  ref?: Ref<ViewInstance> | undefined;
  onFocus?: (() => void) | undefined;
  onBlur?: (() => void) | undefined;
  testID: string;
}) {
  const inactive = busy || off;
  const sending = busy ? busyLabel : undefined;
  const fade = usePressFade();
  const oneHeight = useOneHeight();

  return (
    <PressFade
      key={oneHeight.key}
      ref={ref}
      style={[
        styles.primary,
        off && styles.primaryOff,
        grow && styles.grow,
        oneHeight.style,
        { opacity: fade.opacity },
      ]}
      onLayout={oneHeight.onLayout}
      onPressIn={inactive ? undefined : fade.onPressIn}
      onPressOut={fade.onPressOut}
      onPress={busy ? undefined : onPress}
      // A disabled button lets a tap through to the scroll view under it, which drops the keys mid-request.
      // Pressable lets any non-null disabled overwrite accessibilityState.disabled, so busy leaves it unset.
      disabled={off || undefined}
      // Android names an unlabelled busy view "busy" alone, and keeps that name once it is idle.
      accessibilityLabel={accessibilityLabel ?? sendingName(Platform.OS, label, sending)}
      accessibilityHint={accessibilityHint}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      onFocus={controlTakenThen(onFocus)}
      onBlur={onBlur}
      testID={testID}
    >
      <GrownWords
        size={paired ? tokens.typeBodyPhone.size : CONTROL_TEXT_SIZE}
        weight="semibold"
        style={[styles.label, off ? styles.secondaryInk : styles.onAccent]}
      >
        {sending ?? label}
      </GrownWords>
    </PressFade>
  );
}

export function SecondaryButton({
  label,
  onPress,
  off = false,
  stacked = false,
  paired = false,
  grow = false,
  tall = false,
  link = false,
  room,
  accessibilityLabel,
  ref,
  onFocus,
  onBlur,
  testID,
}: {
  label: string;
  onPress: () => void;
  off?: boolean;
  /** It goes somewhere rather than doing something, and a screen reader says so. */
  link?: boolean;
  /** Full width at the primary button's height, whether under a primary or alone. */
  stacked?: boolean;
  /** In a row beside the primary, at its height and label size. */
  paired?: boolean;
  /** Fills its line once a wrapping row breaks. */
  grow?: boolean;
  /** At the phone primary's height, keeping its own width and label. */
  tall?: boolean;
  /** The row's width: the label wraps between words within it, its lines at the left, and from AX1 a word too wide steps down (sc-137720). */
  room?: number | undefined;
  /** When the visible label leans on its row, as "Unlink" does beside "Google". */
  accessibilityLabel?: string;
  ref?: Ref<ViewInstance> | undefined;
  onFocus?: (() => void) | undefined;
  onBlur?: (() => void) | undefined;
  testID: string;
}) {
  const fade = usePressFade();

  return (
    <PressFade
      ref={ref}
      style={[
        styles.secondary,
        stacked && styles.secondaryStacked,
        paired && styles.inRow,
        grow && styles.grow,
        tall && styles.secondaryTall,
        room != null && styles.shrinks,
        off && styles.secondaryOff,
        { opacity: fade.opacity },
      ]}
      onPressIn={off ? undefined : fade.onPressIn}
      onPressOut={fade.onPressOut}
      onPress={onPress}
      disabled={off}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={link ? 'link' : 'button'}
      accessibilityState={{ disabled: off }}
      onFocus={controlTakenThen(onFocus)}
      onBlur={onBlur}
      testID={testID}
    >
      {room == null ? (
        <Text
          size={paired ? tokens.typeBodyPhone.size : tokens.typeButton.size}
          weight="semibold"
          style={[styles.label, off ? styles.secondaryInk : styles.ink]}
        >
          {label}
        </Text>
      ) : (
        <GrownWords
          size={tokens.typeButton.size}
          weight="semibold"
          style={off ? styles.secondaryInk : styles.ink}
          room={Math.max(0, room - SECONDARY_SIDES)}
        >
          {label}
        </GrownWords>
      )}
    </PressFade>
  );
}

/** Never red, and named for what it ends: "Sign out…" opens a confirm, "Sign it out" confirms. */
export function DestructiveButton({
  label,
  busyLabel,
  onPress,
  busy = false,
  off = false,
  stacked = true,
  accessibilityLabel,
  ref,
  testID,
}: {
  label: string;
  /** Shown while busy; the caller reads them out (useSendingWords), as TalkBack is not told them (sc-162335). */
  busyLabel?: string | undefined;
  onPress: () => void;
  busy?: boolean;
  off?: boolean;
  /** Off, it sits in a row beside secondary buttons at their label size, as Remove… and Unlink… do. */
  stacked?: boolean;
  accessibilityLabel?: string;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  const inactive = busy || off;
  const sending = busy ? busyLabel : undefined;
  const fade = usePressFade();

  return (
    <PressFade
      ref={ref}
      style={[
        styles.secondary,
        stacked ? styles.secondaryStacked : styles.inRow,
        off && styles.secondaryOff,
        { opacity: fade.opacity },
      ]}
      onPressIn={inactive ? undefined : fade.onPressIn}
      onPressOut={fade.onPressOut}
      onPress={busy ? undefined : onPress}
      disabled={off || undefined}
      accessibilityLabel={accessibilityLabel ?? sendingName(Platform.OS, label, sending)}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy }}
      onFocus={controlTaken}
      testID={testID}
    >
      <Text
        size={stacked ? CONTROL_TEXT_SIZE : tokens.typeButton.size}
        weight="semibold"
        style={[styles.label, off ? styles.secondaryInk : styles.ink]}
      >
        {sending ?? label}
      </Text>
    </PressFade>
  );
}

/** A link-weight action with a 44px hit area, for "Keep my current number" and the like. */
export function QuietButton({
  label,
  onPress,
  off = false,
  inset = false,
  accessibilityLabel,
  onFocus,
  onBlur,
  ref,
  testID,
}: {
  label: string;
  onPress: () => void;
  off?: boolean;
  accessibilityLabel?: string;
  /** Beside a pill, in a row: clear of it by its own padding, as a text action inside a notice is. */
  inset?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      style={[styles.quiet, inset && styles.quietInset]}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: off }}
      onFocus={controlTakenThen(onFocus)}
      onBlur={onBlur}
      testID={testID}
    >
      <Text
        size={tokens.typeButton.size}
        weight="semibold"
        style={off ? styles.secondaryInk : styles.accent}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const InAuthFrame = createContext<{ atFoot: boolean } | null>(null);

/** In the signed-out frame a footnote has no rule above it, and on a phone it sits at the screen's foot (sc-28812). */
export function FootnoteInAuthFrame({
  atFoot,
  children,
}: {
  atFoot: boolean;
  children: ReactNode;
}) {
  return <InAuthFrame.Provider value={{ atFoot }}>{children}</InAuthFrame.Provider>;
}

/** Whether the signed-out frame puts what closes the form at the screen's foot. */
export function useAtFoot(): boolean {
  return useContext(InAuthFrame)?.atFoot === true;
}

/** Footnotes one after another, which go to the foot together rather than share the room above them. */
export function Footnotes({ children }: { children: ReactNode }) {
  const atFoot = useAtFoot();

  return <View style={[styles.footnotes, atFoot && styles.footnoteAtFoot]}>{children}</View>;
}

/** "New here? Create an account": the question, the action, and anything said after it. */
export function Footnote({
  question,
  action,
  onPress,
  role = 'button',
  testID,
  after,
}: {
  question?: string;
  action: string;
  onPress: () => void;
  role?: 'button' | 'link';
  testID: string;
  after?: string;
}) {
  const inAuthFrame = useContext(InAuthFrame);

  return (
    <View
      style={[
        styles.footnote,
        inAuthFrame == null && styles.footnoteRuled,
        inAuthFrame?.atFoot === true && styles.footnoteAtFoot,
      ]}
    >
      {question != null && (
        <Text size={tokens.typeBodyPhone.size} style={styles.secondaryInk}>
          {question}
        </Text>
      )}
      <Pressable
        style={styles.footnoteAction}
        onPress={onPress}
        accessibilityRole={role}
        onFocus={controlTaken}
        testID={testID}
      >
        <Text size={tokens.typeBodyPhone.size} weight="semibold" style={styles.accent}>
          {action}
        </Text>
      </Pressable>
      {after != null && (
        <Text size={tokens.typeBodyPhone.size} style={styles.secondaryInk}>
          {after}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  primary: {
    minHeight: tokens.sizeHitPhonePrimary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXxl,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
    backgroundColor: tokens.colorAccentHover,
  },
  primaryOff: { backgroundColor: tokens.colorBorder },
  secondary: {
    alignSelf: 'flex-start',
    minHeight: tokens.sizeHit,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceXl,
    paddingVertical: tokens.spaceXs,
    borderRadius: tokens.sizeHit / 2,
    borderWidth: 1,
    borderColor: tokens.colorControlBorder,
    backgroundColor: tokens.colorCard,
  },
  secondaryStacked: {
    alignSelf: 'stretch',
    alignItems: 'center',
    minHeight: tokens.sizeHitPhonePrimary,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
  },
  secondaryTall: {
    minHeight: tokens.sizeHitPhonePrimary,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
  },
  inRow: {
    alignItems: 'center',
    minHeight: tokens.sizeHitPhonePrimary,
    paddingHorizontal: tokens.spaceXxl,
    borderRadius: tokens.sizeHitPhonePrimary / 2,
  },
  grow: { flexGrow: 1 },
  shrinks: { flexShrink: 1 },
  secondaryOff: { backgroundColor: tokens.colorInset, borderColor: tokens.colorBorder },
  quiet: { minHeight: tokens.sizeHit, alignItems: 'center', justifyContent: 'center' },
  quietInset: { paddingHorizontal: tokens.spaceLg },
  footnote: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceXs,
  },
  footnoteRuled: {
    paddingTop: tokens.spaceLg,
    borderTopWidth: 1,
    borderTopColor: tokens.colorInsetBorder,
  },
  footnoteAtFoot: { marginTop: 'auto' },
  footnotes: { gap: tokens.spaceXl },
  footnoteAction: { minHeight: tokens.sizeHit, justifyContent: 'center' },
  label: { textAlign: 'center' },
  onAccent: { color: tokens.colorInkOnDark },
  ink: { color: tokens.colorInk },
  secondaryInk: { color: tokens.colorInkSecondary },
  accent: { color: tokens.colorAccentText },
});
