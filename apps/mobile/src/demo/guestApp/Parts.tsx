import { Children, type ReactNode, type Ref, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  type StyleProp,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  type TextInputProps,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { useFocusedFieldWatch } from '../../components/focusedField.ts';
import { useKeysCover } from '../../components/keyboardWatch.ts';
import { ReadOut } from '../../components/ReadOut.tsx';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { Text } from '../../components/Text.tsx';
import { fieldDefaults, fieldName } from '../../kit/fields.ts';
import { inputFaced, type WeightName } from '../../theme/fonts.ts';
import { Fade } from './Artwork.tsx';
import { LOOK, PRIMARY_SHADOW, SHADOW } from './guestAppLook.ts';
import { GUEST_GLYPHS, type GuestGlyphName } from './guestGlyphs.ts';
import type { Reply } from './guestAppModel.ts';

export const DOCK_ROOM = 116;
const COLUMN = 560;

export function Icon({
  name,
  size = 20,
  colour = LOOK.second,
  weight = 2,
}: {
  name: GuestGlyphName;
  size?: number;
  colour?: string;
  weight?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={colour}
      strokeWidth={name === 'more' ? 3.2 : weight}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {GUEST_GLYPHS[name].map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}

const TIGHT = 22;

/** Titles are large already, so they grow less than what they head. */
const growsTo = (size: number): number => (size >= 26 ? 1.4 : size >= 20 ? 1.6 : 2.4);

/** Text past the size where rows stack and small pictures give way to words. */
export const useLargeText = (): boolean => useWindowDimensions().fontScale >= 1.5;

export function Words({
  children,
  size = 16,
  weight = 'regular',
  colour = LOOK.ink,
  line = 1.35,
  centred = false,
  heading = false,
  most = growsTo(size),
}: {
  children: string;
  size?: number;
  weight?: WeightName;
  colour?: string;
  line?: number;
  centred?: boolean;
  heading?: boolean;
  /** The most it grows with the phone's text size. */
  most?: number;
}) {
  return (
    <Text
      maxFontSizeMultiplier={most}
      size={size}
      weight={weight}
      accessibilityRole={heading ? 'header' : undefined}
      style={[
        { color: colour, lineHeight: Math.round(size * line) },
        size >= TIGHT && { letterSpacing: -0.02 * size },
        centred && styles.centred,
      ]}
    >
      {children}
    </Text>
  );
}

export function Quiet({
  children,
  size = 16,
  centred = false,
}: {
  children: string;
  size?: number;
  centred?: boolean;
}) {
  return (
    <Words size={size} colour={LOOK.second} line={1.5} centred={centred}>
      {children}
    </Words>
  );
}

export function Heading({ title, children }: { title: string; children?: string }) {
  return (
    <View style={styles.heading}>
      <Words size={28} weight="bold" line={1.14} heading>
        {title}
      </Words>
      {children != null && <Quiet size={17}>{children}</Quiet>}
    </View>
  );
}

export function CardTitle({ children }: { children: string }) {
  return (
    <Words size={20} weight="bold" line={1.2} heading>
      {children}
    </Words>
  );
}

export type ButtonKind = 'primary' | 'plain' | 'text' | 'tint' | 'glass' | 'white';

const BUTTON_INK: Readonly<Record<ButtonKind, string>> = {
  primary: LOOK.white,
  plain: LOOK.ink,
  text: LOOK.accent,
  tint: LOOK.accent,
  glass: LOOK.white,
  white: LOOK.ink,
};

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  off = false,
  fits = false,
  centred = false,
  grows = false,
  named,
  ref,
  testID,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: GuestGlyphName;
  off?: boolean;
  /** As wide as its label. */
  fits?: boolean;
  centred?: boolean;
  grows?: boolean;
  /** When the label leans on what is beside it, as Remove does beside an address. */
  named?: string;
  ref?: Ref<ViewInstance>;
  testID?: string;
}) {
  const ink = off ? LOOK.second : BUTTON_INK[kind];

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={named ?? label}
      accessibilityState={{ disabled: off }}
      style={({ pressed }) => [
        styles.button,
        BUTTONS[kind],
        off && styles.buttonOff,
        fits && styles.fits,
        kind === 'text' && fits && !centred && styles.textAtEdge,
        centred && styles.inMiddle,
        grows && styles.grow,
        pressed && styles.pressed,
      ]}
      testID={testID ?? `guest-app.${label}`}
    >
      {icon != null && <Icon name={icon} size={19} colour={ink} />}
      <View style={styles.shrinks}>
        <Words weight="semibold" size={fits ? 15 : 16} colour={ink} line={1.25} centred>
          {label}
        </Words>
      </View>
    </Pressable>
  );
}

export function RoundButton({
  icon,
  label,
  onPress,
  ref,
}: {
  icon: GuestGlyphName;
  label: string;
  onPress: () => void;
  ref?: Ref<ViewInstance>;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      testID={`guest-app.${label}`}
    >
      <Icon name={icon} colour={LOOK.ink} />
    </Pressable>
  );
}

export function BackPill({
  label = 'Back',
  icon = 'back',
  onPress,
}: {
  label?: string;
  icon?: 'back' | null;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={icon == null || label === 'Back' ? label : `Back, ${label}`}
      style={({ pressed }) => [
        styles.backPill,
        icon == null && styles.noIcon,
        pressed && styles.pressed,
      ]}
      testID="guest-app.back"
    >
      {icon != null && <Icon name="back" colour={LOOK.ink} weight={2.4} />}
      <View style={styles.shrinks}>
        <Words weight="semibold" line={1.25} most={1.3}>
          {label}
        </Words>
      </View>
    </Pressable>
  );
}

export function TopBar({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.topBar}>
      {left ?? <View />}
      {right}
    </View>
  );
}

export function Page({
  bar,
  children,
  foot,
  dock,
  centred = false,
  wide = false,
  inPane = false,
  dark = false,
  clear = false,
  fromEnd = false,
  gap = 16,
}: {
  bar?: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
  dock?: ReactNode;
  centred?: boolean;
  /** A tablet's list, which fills the width. */
  wide?: boolean;
  /** Beside the list on a tablet, which holds the safe area. */
  inPane?: boolean;
  dark?: boolean;
  /** Over a picture the screen draws behind it. */
  clear?: boolean;
  /** Opens at its newest line, as a conversation does. */
  fromEnd?: boolean;
  gap?: number;
}) {
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const column = wide ? styles.wide : styles.column;
  const page = useRef<ViewInstance>(null);
  const { cover, measure } = useKeysCover(page, useWindowOrigin());
  const typing = cover > 0;
  const toEnd = () => {
    if (fromEnd) scroll.current?.scrollToEnd({ animated: false });
  };
  // Android lays the page out again after it says it has, and a scroll asked for before that stops short.
  useEffect(() => {
    if (!fromEnd) return undefined;
    const wait = setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 80);

    return () => clearTimeout(wait);
  }, [fromEnd, cover]);
  const bottom = typing ? 8 : Math.max(insets.bottom, 16);

  return (
    <View
      ref={page}
      onLayout={measure}
      style={[
        styles.page,
        dark && styles.dark,
        clear && styles.clear,
        { paddingTop: insets.top + (inPane ? 16 : 6), paddingBottom: cover },
      ]}
    >
      {bar != null && <View style={column}>{bar}</View>}
      <ScrollView
        ref={scroll}
        onContentSizeChange={toEnd}
        onLayout={toEnd}
        style={styles.fill}
        contentContainerStyle={[
          styles.body,
          column,
          { gap, paddingBottom: dock == null || typing ? 28 : DOCK_ROOM + insets.bottom / 2 },
          centred && styles.middle,
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {foot != null && (
        <View style={[styles.foot, column, { paddingBottom: bottom + 4 }]}>{foot}</View>
      )}
      {dock != null && (
        <View style={[styles.dockHold, { bottom: cover }]} pointerEvents="box-none">
          <View style={styles.dockFade}>
            <Fade
              colour={LOOK.page}
              stops={[
                [0, 0],
                [1, 1],
              ]}
            />
          </View>
          <View style={styles.dockFill} />
          <View style={[styles.dockColumn, { paddingBottom: bottom }]} pointerEvents="box-none">
            {dock}
          </View>
        </View>
      )}
    </View>
  );
}

export function Card({
  children,
  gap = 9,
  style,
}: {
  children: ReactNode;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.card, { gap }, style]}>{children}</View>;
}

export function Rule() {
  return <View style={styles.rule} />;
}

const REPLY_WORDS: Readonly<Record<Reply | 'off', string>> = {
  coming: 'Coming',
  no: 'Not coming',
  maybe: 'Not sure yet',
  none: 'No reply yet',
  off: 'Called off',
};

export function ReplyMark({ reply, size = 15 }: { reply: Reply | 'off'; size?: number }) {
  return (
    <View style={styles.reply}>
      <Svg width={18} height={18} viewBox="0 0 20 20" fill="none" strokeLinecap="round">
        {reply === 'coming' && (
          <>
            <Circle cx={10} cy={10} r={10} fill={LOOK.done} />
            <Path d="M5.8 10.3 8.7 13l5.5-5.8" stroke={LOOK.white} strokeWidth={2.2} />
          </>
        )}
        {reply === 'no' && (
          <>
            <Circle cx={10} cy={10} r={10} fill={LOOK.grey} />
            <Path d="M6 10h8" stroke={LOOK.white} strokeWidth={2.2} />
          </>
        )}
        {reply === 'maybe' && (
          <Circle cx={10} cy={10} r={8.5} fill={LOOK.waitTint} stroke={LOOK.wait} strokeWidth={3} />
        )}
        {reply === 'none' && (
          <Circle cx={10} cy={10} r={8.8} fill={LOOK.card} stroke={LOOK.grey} strokeWidth={2} />
        )}
        {reply === 'off' && (
          <>
            <Circle cx={10} cy={10} r={8.8} fill={LOOK.card} stroke={LOOK.bad} strokeWidth={2} />
            <Path d="m7 7 6 6m0-6-6 6" stroke={LOOK.bad} strokeWidth={2} />
          </>
        )}
      </Svg>
      <View style={styles.shrinks}>
        <Words size={size} weight="semibold" line={1.25}>
          {REPLY_WORDS[reply]}
        </Words>
      </View>
    </View>
  );
}

export const replyWords = (reply: Reply | 'off'): string => REPLY_WORDS[reply];

const NOTICES = {
  info: [LOOK.tint, LOOK.ink, 'alert'],
  warn: [LOOK.waitTint, '#5F3D0A', 'alert'],
  bad: [LOOK.badTint, LOOK.badText, 'alert'],
  offline: [LOOK.offline, LOOK.ink, 'offline'],
  good: [LOOK.doneTint, '#0F4F33', 'tick'],
} as const;

export function Notice({
  children,
  kind = 'info',
  icon,
}: {
  children: string;
  kind?: keyof typeof NOTICES;
  icon?: GuestGlyphName;
}) {
  const [fill, ink, mark] = NOTICES[kind];

  return (
    <ReadOut words={children}>
      <View style={[styles.notice, { backgroundColor: fill }]}>
        <Icon name={icon ?? mark} colour={ink} />
        <View style={styles.fill}>
          <Words size={15} weight="medium" colour={ink} line={1.4}>
            {children}
          </Words>
        </View>
      </View>
    </ReadOut>
  );
}

export function IconTile({
  name,
  size = 38,
  fill = LOOK.tint,
  colour = LOOK.accent,
}: {
  name: GuestGlyphName;
  size?: number;
  fill?: string;
  colour?: string;
}) {
  return (
    <View
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: size * 0.32, backgroundColor: fill },
      ]}
    >
      <Icon name={name} size={size > 44 ? size / 2 - 4 : 20} colour={colour} />
    </View>
  );
}

export function Item({
  icon,
  title,
  sub,
  onPress,
  trail,
  quiet = false,
  ref,
}: {
  icon: GuestGlyphName;
  title: string;
  sub?: string;
  onPress?: () => void;
  trail?: ReactNode;
  quiet?: boolean;
  ref?: Ref<ViewInstance>;
}) {
  const inside = (
    <>
      <IconTile
        name={icon}
        fill={quiet ? LOOK.quiet : LOOK.tint}
        colour={quiet ? LOOK.ink : LOOK.accent}
      />
      <View style={styles.fill}>
        <Words weight="semibold" line={1.3}>
          {title}
        </Words>
        {sub != null && (
          <Words size={14} colour={LOOK.second} line={1.4}>
            {sub}
          </Words>
        )}
      </View>
      {trail ?? (onPress != null && <Icon name="next" size={18} colour={LOOK.third} />)}
    </>
  );
  if (onPress == null) return <View style={styles.item}>{inside}</View>;

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={sub == null ? title : `${title}. ${sub}`}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
      testID={`guest-app.${title}`}
    >
      {inside}
    </Pressable>
  );
}

export function Items({ children }: { children: ReactNode }) {
  return (
    <Card style={styles.items}>
      {Children.toArray(children).map((item, index) => (
        <View key={index} style={styles.itemHold}>
          {index > 0 && <View style={[styles.rule, styles.ruleIn]} />}
          {item}
        </View>
      ))}
    </Card>
  );
}

export function GuestSwitch({
  on,
  label,
  onChange,
}: {
  on: boolean;
  label: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <Pressable
      onPress={() => onChange(!on)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      style={styles.switchHold}
      testID={`guest-app.switch.${label}`}
    >
      <View style={[styles.track, on && styles.trackOn]}>
        <View style={styles.knob} />
      </View>
    </Pressable>
  );
}

export function Radio({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      style={[styles.radio, on && styles.radioOn]}
      testID={`guest-app.${label}`}
    >
      <View style={[styles.radioMark, on && styles.radioMarkOn]} />
      <View style={styles.fill}>
        <Words size={17} weight={on ? 'semibold' : 'medium'}>
          {label}
        </Words>
      </View>
    </Pressable>
  );
}

export function GuestField({
  label,
  error,
  hint,
  ...input
}: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const [focused, setFocused] = useState(false);
  const box = useRef<ViewInstance>(null);
  const watch = useFocusedFieldWatch(box);

  return (
    <View ref={box} {...watch} style={styles.field}>
      <Words size={15} weight="semibold">
        {label}
      </Words>
      <TextInput
        {...fieldDefaults(Platform.OS)}
        {...input}
        {...fieldName(Platform.OS, label, {})}
        accessibilityHint={error ?? hint}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={inputFaced([
          styles.input,
          focused && styles.inputFocused,
          error != null && styles.inputWrong,
        ])}
        testID={`guest-app.field.${label}`}
      />
      {error != null ? (
        <FieldError>{error}</FieldError>
      ) : (
        hint != null && (
          <Words size={14} colour={LOOK.second}>
            {hint}
          </Words>
        )
      )}
    </View>
  );
}

export function FieldError({ children }: { children: string }) {
  return (
    <ReadOut words={children}>
      <View style={styles.error}>
        <Icon name="alert" size={16} colour={LOOK.badText} />
        <View style={styles.fill}>
          <Words size={14} weight="medium" colour={LOOK.badText}>
            {children}
          </Words>
        </View>
      </View>
    </ReadOut>
  );
}

export function Alone({
  icon,
  title,
  children,
  fill = LOOK.tint,
  colour = LOOK.accent,
  action,
}: {
  icon: GuestGlyphName;
  title: string;
  children: string;
  fill?: string;
  colour?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.alone}>
      <IconTile name={icon} size={72} fill={fill} colour={colour} />
      <Words size={24} weight="bold" line={1.2} centred heading>
        {title}
      </Words>
      <Quiet size={17} centred>
        {children}
      </Quiet>
      {action}
    </View>
  );
}

export const sheetBody = {
  gap: 13,
  paddingHorizontal: 22,
  paddingTop: 30,
  paddingBottom: 16,
} as const;

const BUTTONS = StyleSheet.create({
  primary: { backgroundColor: LOOK.accent, boxShadow: PRIMARY_SHADOW },
  plain: { backgroundColor: LOOK.card, borderWidth: 1, borderColor: LOOK.control },
  text: { backgroundColor: 'transparent' },
  tint: { backgroundColor: LOOK.tint },
  glass: { backgroundColor: LOOK.glass },
  white: { backgroundColor: LOOK.card, boxShadow: SHADOW },
});

const styles = StyleSheet.create({
  centred: { textAlign: 'center' },
  fill: { flex: 1, minWidth: 0 },
  grow: { flexGrow: 1, flexBasis: 130 },
  shrinks: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
  heading: { gap: 8 },
  button: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 25,
  },
  buttonOff: { backgroundColor: LOOK.line, boxShadow: 'none' },
  fits: { minHeight: 44, alignSelf: 'flex-start', paddingHorizontal: 16, borderRadius: 22 },
  textAtEdge: { paddingHorizontal: 0 },
  inMiddle: { alignSelf: 'center' },
  round: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: LOOK.card,
    boxShadow: SHADOW,
  },
  backPill: {
    flexShrink: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 18,
    borderRadius: 22,
    backgroundColor: LOOK.card,
    boxShadow: SHADOW,
  },
  noIcon: { paddingLeft: 20, paddingRight: 20 },
  topBar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 20,
  },
  page: { flex: 1, backgroundColor: LOOK.page },
  dark: { backgroundColor: LOOK.dark },
  clear: { backgroundColor: 'transparent' },
  column: { width: '100%', maxWidth: COLUMN, alignSelf: 'center' },
  wide: { width: '100%' },
  body: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 16 },
  middle: { justifyContent: 'center' },
  foot: { gap: 6, paddingHorizontal: 20, paddingTop: 12 },
  dockHold: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 34 },
  dockFade: { position: 'absolute', top: 0, left: 0, right: 0, height: 50, pointerEvents: 'none' },
  dockFill: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: LOOK.page,
    pointerEvents: 'none',
  },
  dockColumn: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', paddingHorizontal: 20 },
  card: { padding: 18, borderRadius: 22, backgroundColor: LOOK.card, boxShadow: SHADOW },
  rule: { height: 1, backgroundColor: LOOK.line },
  ruleIn: { marginLeft: 51 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: 16,
  },
  tile: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  item: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 13 },
  items: { paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  itemHold: { gap: 10 },
  switchHold: { width: 52, height: 44, justifyContent: 'center' },
  track: {
    width: 52,
    height: 32,
    padding: 3,
    borderRadius: 16,
    alignItems: 'flex-start',
    backgroundColor: LOOK.field,
  },
  trackOn: { alignItems: 'flex-end', backgroundColor: LOOK.accent },
  knob: { width: 26, height: 26, borderRadius: 13, backgroundColor: LOOK.card },
  radio: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    margin: 1,
    borderColor: LOOK.control,
    borderRadius: 16,
    backgroundColor: LOOK.card,
  },
  radioOn: { borderWidth: 2, margin: 0, borderColor: LOOK.accent, backgroundColor: LOOK.tint },
  radioMark: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: LOOK.field },
  radioMarkOn: { borderWidth: 7, borderColor: LOOK.accent, backgroundColor: LOOK.card },
  field: { gap: 7 },
  input: {
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 2,
    borderColor: LOOK.field,
    borderRadius: 12,
    backgroundColor: LOOK.card,
    color: LOOK.ink,
    fontSize: 17,
  },
  inputFocused: { borderColor: LOOK.accent },
  inputWrong: { borderColor: LOOK.bad },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  alone: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 10,
    paddingBottom: 60,
  },
});
