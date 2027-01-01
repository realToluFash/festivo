import { type ReactElement, type ReactNode, type Ref, useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Platform,
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';

import { useWindowDimensions } from '../layout/useWindowDimensions.ts';
import { Text, TitleCap } from './Text.tsx';
import {
  type BackSizing,
  PILL_ABOVE,
  PILL_GAP,
  PILL_LEFT,
  PILL_RIGHT,
  backRoomIsLaid,
  backRoomStands,
  backScale,
  backWordSize,
  nameOrBack,
  pillBack,
} from '../layout/focusedHeader.ts';
import { sendingName } from '../kit/readOut.ts';
import { TURNING_SIDE, heldWidth, markRoom } from '../kit/heldWidth.ts';
import type { Family, WeightName } from '../theme/fonts.ts';
import { tokens } from '../theme/tokens.ts';
import {
  besideGlyphInPill,
  capInDisc,
  capUnderTitle,
  grownPad,
  piecesIn,
  windowAt,
  wordsIn,
  wrapOf,
} from '../layout/textSize.ts';
import { useWindowFrame } from '../layout/useLayout.ts';
import { Glyph, type GlyphName } from './Glyph.tsx';
import { Initials } from './Initials.tsx';
import type { ShellSection } from './settingsShell.ts';
import { TurningMark } from './SummaryRows.tsx';
import { useTurningWords } from './ReadOut.tsx';
import { MeasuredWords } from './Title.tsx';
import type { CoverLayout } from './TodayCover.tsx';

export const TYPE = {
  titlePhone: 34,
  titlePortrait: 40,
  titlePane: 28,
  card: 19,
  row: 16,
  body: 15,
  line: 14.5,
  small: 13.5,
  meta: 12.5,
} as const;

export const CARD_RADIUS = tokens.space3xl;

export function Card({
  children,
  gap = 14,
  style,
  testID,
}: {
  children: ReactNode;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <View style={[styles.card, { gap }, style]} testID={testID}>
      {children}
    </View>
  );
}

export function CardHead({
  title,
  line,
  right,
}: {
  title: string;
  line?: string;
  right?: ReactNode;
}) {
  return (
    <View style={styles.headWords}>
      <View style={styles.headRow}>
        <Text size={TYPE.card} weight="bold" accessibilityRole="header" style={styles.headTitle}>
          {title}
        </Text>
        {right}
      </View>
      {line != null && (
        <Text size={TYPE.line} weight="medium" style={styles.secondary}>
          {line}
        </Text>
      )}
    </View>
  );
}

export function Caps({ text, top = 0 }: { text: string; top?: number }) {
  return (
    <Text
      size={12}
      weight="semibold"
      accessibilityRole="header"
      style={[styles.caps, { marginTop: top }]}
    >
      {text.toUpperCase()}
    </Text>
  );
}

export type PillKind = 'primary' | 'secondary' | 'danger' | 'dangerQuiet' | 'quiet' | 'off';

const PILL: Record<PillKind, { fill: string; ink: string; ring?: string }> = {
  primary: { fill: tokens.colorAccent, ink: tokens.colorInkOnDark },
  secondary: { fill: tokens.colorCard, ink: tokens.colorInk, ring: tokens.colorBorder },
  danger: { fill: tokens.colorBroken, ink: tokens.colorInkOnDark },
  dangerQuiet: { fill: tokens.colorCard, ink: tokens.colorBroken, ring: tokens.colorBroken },
  quiet: { fill: 'transparent', ink: tokens.colorAccentText },
  off: { fill: tokens.colorNeutralFill, ink: tokens.colorInkSecondary },
};

/** B's buttons: a pill, filled for the one thing to do, outlined in red to open something that cannot be undone. */
export function Pill({
  label,
  busyLabel,
  kind = 'primary',
  onPress,
  glyph,
  busy = false,
  full = true,
  height = tokens.sizeHitPhoneHero,
  grows = false,
  fitWidth,
  sides,
  focusable = true,
  steady = false,
  startWidth,
  onWidth,
  accessibilityLabel,
  testID,
  ref,
}: {
  label: string;
  /** Shown while busy; the caller reads them out (useSendingWords), as TalkBack is not told them (sc-162335). */
  busyLabel?: string | undefined;
  kind?: PillKind;
  onPress?: () => void;
  glyph?: GlyphName;
  busy?: boolean;
  full?: boolean;
  height?: number;
  /** At least `height`, and as tall as its words: the label grows with the text size, each word whole (sc-66900). */
  grows?: boolean;
  /** The available width for a growing pill, or null to draw at its natural size. */
  fitWidth?: number | null | undefined;
  /** The padding at its left and right, instead of its shape's own. */
  sides?: number;
  /** False for one drawn unseen, which a keyboard's Tab must pass by (sc-213938). */
  focusable?: boolean | undefined;
  /** A growing pill as wide and as tall as the larger of its two labels, so going busy moves nothing around it (sc-213753). */
  steady?: boolean;
  /** A steady pill's whole width, measured elsewhere: held from its first draw until it has measured its own. */
  startWidth?: number | undefined;
  onWidth?: (width: number) => void;
  accessibilityLabel?: string;
  testID?: string;
  ref?: Ref<ViewInstance> | undefined;
}) {
  const look = PILL[busy ? 'off' : kind];
  const sending = busy ? busyLabel : undefined;
  const shown = sending ?? label;
  useTurningWords(busy, busyLabel);
  const off = busy || kind === 'off';
  const textSize = height >= tokens.sizeHitPhonePrimary ? 16 : TYPE.body;
  const ring = look.ring == null ? 0 : 1.5;
  const shape = full ? styles.pillFull : styles.pillFit;
  const quiet = kind === 'quiet' ? styles.pillQuiet : undefined;
  const holds = grows && steady && busyLabel != null;
  const turning = busy && !holds;
  const side = sides ?? (quiet ?? shape).paddingHorizontal;
  const pad = grownPad(height, textSize, ring);
  const fits = {
    size: textSize,
    chrome: 2 * (side + ring),
    pad: pad + ring,
    ring,
    fitWidth,
  };
  const grown = useGrownLabel({
    ...fits,
    on: grows,
    label: holds ? label : shown,
    glyph: turning || glyph == null ? 0 : PILL_GLYPH_SIZE / textSize,
    beside: turning ? markRoom(TURNING_SIDE) : glyph == null ? 0 : tokens.spaceSm,
  });
  const grownBusy = useGrownLabel({
    ...fits,
    on: holds,
    label: holds ? busyLabel : '',
    glyph: 0,
    beside: markRoom(TURNING_SIDE),
  });
  const multiplier = holds ? Math.min(grown.multiplier, grownBusy.multiplier) : grown.multiplier;
  const held = useHeldSize({
    faces: holds
      ? [
          { words: label, mark: glyph == null ? 0 : PILL_GLYPH_SIZE * grown.glyphScale },
          { words: busyLabel, mark: TURNING_SIDE },
        ]
      : [],
    size: textSize,
    multiplier,
    side,
    full,
  });

  const heldAt = held.width != null ? held.width + 2 * (side + ring) : holds ? startWidth : null;

  return (
    <Pressable
      ref={ref}
      onPress={off ? undefined : onPress}
      disabled={off}
      onLayout={
        (grows && fitWidth === undefined) || onWidth != null
          ? (event) => {
              const { width } = event.nativeEvent.layout;
              if (grows && fitWidth === undefined) {
                grown.room(width);
                grownBusy.room(width);
              }
              if (!holds || full || held.width != null) onWidth?.(width);
            }
          : undefined
      }
      style={({ pressed }) => [
        styles.pill,
        grows
          ? [
              styles.pillGrows,
              {
                minHeight: Math.max(height, held.height + 2 * (pad + ring)),
                paddingVertical: pad,
              },
              heldAt != null && { width: heldAt, maxWidth: '100%' },
            ]
          : { height, borderRadius: height / 2 },
        { backgroundColor: look.fill, borderWidth: ring, borderColor: look.ring },
        shape,
        quiet,
        sides != null && { paddingHorizontal: sides },
        pressed && styles.pressed,
      ]}
      // Android needs both: `focusable` alone leaves the view a Tab stop (sc-213938).
      accessible={focusable}
      focusable={focusable}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      accessibilityLabel={accessibilityLabel ?? sendingName(Platform.OS, label, sending)}
      testID={testID}
    >
      {grown.measure}
      {grownBusy.measure}
      {held.measure}
      {busy && <TurningMark side={TURNING_SIDE} />}
      {!busy && glyph != null && (
        <Glyph name={glyph} size={PILL_GLYPH_SIZE * grown.glyphScale} ink={look.ink} weight={2.1} />
      )}
      <Text
        size={textSize}
        weight="semibold"
        numberOfLines={grows ? undefined : 1}
        maxFontSizeMultiplier={grows ? multiplier : undefined}
        accessible={false}
        style={[{ color: look.ink }, grows && styles.pillWords]}
      >
        {shown}
      </Text>
    </Pressable>
  );
}

const PILL_GLYPH_SIZE = 18;

/** The room the larger of a pill's faces takes, each drawn hidden: its width on one line when the pill is not full, then its height once laid out at that width. */
function useHeldSize({
  faces,
  size,
  multiplier,
  side,
  full,
}: {
  faces: readonly { words: string; mark: number }[];
  size: number;
  multiplier: number;
  side: number;
  full: boolean;
}) {
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [heights, setHeights] = useState<Record<string, number>>({});
  const key = (words: string) => `${multiplier}|${words}`;
  const natural = full ? null : heldWidth(faces, (words) => widths[key(words)]);
  const laid = full || natural != null;

  return {
    width: natural,
    height: laid ? Math.max(0, ...faces.map(({ words }) => heights[key(words)] ?? 0)) : 0,
    measure:
      faces.length === 0 ? null : (
        <>
          {!full && (
            <MeasuredWords
              words={faces.map(({ words }) => words)}
              size={size}
              weight="semibold"
              maxFontSizeMultiplier={multiplier}
              onWidth={(words, width) => setWidths((now) => filed(now, key(words), width))}
            />
          )}
          {laid && (
            <View
              style={[styles.heldFaces, { left: side, right: side }]}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {faces.map(({ words, mark }) => (
                <View
                  key={key(words)}
                  style={styles.pill}
                  onLayout={(event) => {
                    const { height } = event.nativeEvent.layout;
                    setHeights((now) => filed(now, key(words), height));
                  }}
                >
                  {mark > 0 && <View style={{ width: mark, height: mark }} />}
                  <Text
                    size={size}
                    weight="semibold"
                    maxFontSizeMultiplier={multiplier}
                    accessible={false}
                    style={styles.pillWords}
                  >
                    {words}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </>
      ),
  };
}

function filed(now: Record<string, number>, key: string, value: number): Record<string, number> {
  return now[key] === value ? now : { ...now, [key]: value };
}

/** A growing pill's label: its full size while its widest word fits beside the glyph, which grows with it; else the largest that fits, never under `size` (sc-13496). */
export function useGrownLabel({
  on,
  label,
  size,
  weight = 'semibold',
  family = 'sans',
  glyph,
  beside,
  chrome,
  pad,
  ring,
  fitWidth,
}: {
  on: boolean;
  label: string;
  size: number;
  weight?: WeightName;
  family?: Family;
  /** The glyph's side per unit of the label's size, 0 when it does not grow. */
  glyph: number;
  /** What sits beside the words at every size: the gap, and a mark that does not grow. */
  beside: number;
  /** The pill's sides and ring. */
  chrome: number;
  /** Its padding and ring above and below the words. */
  pad: number;
  ring: number;
  fitWidth?: number | null | undefined;
}) {
  const { fontScale } = useWindowDimensions();
  const cap = useContext(TitleCap);
  const start = size * capUnderTitle(cap ?? Infinity, size, fontScale);
  const key = `${start}|${label}`;
  const words = [...new Set([...wordsIn([label]), ...piecesIn([label], Platform.OS)])];
  const [measured, setMeasured] = useState<{ key: string; widths: Record<string, number> }>({
    key: '',
    widths: {},
  });
  const [width, setWidth] = useState<number | null>(null);
  const available = fitWidth === undefined ? width : fitWidth;
  const widths = measured.key === key ? measured.widths : {};
  const whole = widths[`\n${label}`];
  const known = whole != null && words.every((word) => widths[word] != null);
  const keep = (name: string, measuredWidth: number) =>
    setMeasured((now) => {
      const kept = now.key === key ? now.widths : {};

      return kept[name] === measuredWidth
        ? now
        : { key, widths: { ...kept, [name]: measuredWidth } };
    });
  const drawn =
    !on || available == null || !known
      ? start
      : besideGlyphInPill({
          size,
          start,
          wrap: wrapOf(label, widths, whole, Platform.OS),
          glyph,
          beside,
          width: available,
          sides: chrome / 2,
          pad,
          ring,
        });

  return {
    measure:
      on && fitWidth !== null ? (
        <>
          <MeasuredWords
            words={words.filter((word) => widths[word] == null)}
            size={size}
            weight={weight}
            family={family}
            maxFontSizeMultiplier={start / size}
            onWidth={keep}
          />
          <MeasuredWords
            words={whole == null ? [label] : []}
            size={size}
            weight={weight}
            family={family}
            maxFontSizeMultiplier={start / size}
            onWidth={(_, measuredWidth) => keep(`\n${label}`, measuredWidth)}
          />
        </>
      ) : null,
    multiplier: drawn / size,
    glyphScale: on ? Math.max(1, Math.min(drawn / size, fontScale)) : 1,
    room: (next: number) => setWidth((now) => (now === next ? now : next)),
  };
}

/** A pair of choices: on a phone a stack with the confirming one on top, on a tablet a row with the dismissive one first. */
export function Pair({
  layout,
  dismiss,
  confirm,
}: {
  layout: CoverLayout;
  dismiss: ReactElement;
  confirm: ReactElement;
}) {
  if (layout === 'phone')
    return (
      <View style={styles.stack}>
        {confirm}
        {dismiss}
      </View>
    );

  return (
    <View style={styles.pairRow}>
      {dismiss}
      {confirm}
    </View>
  );
}

/** A back's word sized by `backWordSize`, measured; the room is relearned when Refreshing… comes or goes beside it (sc-68778) or a turn changes the window or its frame (sc-90463), and a room learned stepped down is dropped once the word is remeasured (sc-74113). */
export function useBackWord(
  word: string,
  back: BackSizing,
  besideShown = false,
  { fullSize = false } = {},
) {
  const { width: windowWidth } = useWindowDimensions();
  const key = `${back.full}|${word}`;
  const [width, setWidth] = useState<{ key: string; width: number } | null>(null);
  const roomKey = `${key}|${windowAt(windowWidth, useWindowFrame().width)}|${besideShown}`;
  const [room, setRoom] = useState<{
    key: string;
    width: number;
    size: number;
    word: number | null;
  } | null>(null);
  const measured = width?.key === key ? width.width : null;
  const known = room?.key === roomKey && backRoomStands(back, room, measured) ? room.width : null;
  const size =
    fullSize || measured == null || known == null ? back.full : backWordSize(back, measured, known);

  return {
    size,
    word: measured,
    room: known,
    measure: (
      <MeasuredWords
        words={[word]}
        size={back.full}
        weight="semibold"
        allowFontScaling={false}
        onWidth={(_, drawn) => setWidth({ key, width: drawn })}
      />
    ),
    onLayout: (event: LayoutChangeEvent) => {
      const laid = event.nativeEvent.layout.width;

      if (size === back.full || (measured != null && backRoomIsLaid(back, measured, size, laid)))
        setRoom({ key: roomKey, width: laid, size, word: measured });
    },
  };
}

/** At least 44, a capsule as tall as its word, the ‹ growing with it; a word wider than its room steps down to fit, never below 15 (sc-37903). */
export function Back({
  label,
  onPress,
  off = false,
  besideShown = false,
  focusable,
  nativeID,
  testID,
}: {
  label?: string;
  onPress: () => void;
  off?: boolean | undefined;
  besideShown?: boolean;
  focusable?: boolean | undefined;
  nativeID?: string | undefined;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const scale = backScale(fontScale, useContext(TitleCap));
  const place = label ?? t('settings.title');
  const back = pillBack(scale);
  const word = useBackWord(place, back, besideShown);

  return (
    <>
      {word.measure}
      <BackPill
        place={place}
        back={back}
        size={word.size}
        onPress={onPress}
        onLayout={word.onLayout}
        off={off}
        nativeID={nativeID}
        focusable={focusable}
        testID={testID}
      />
    </>
  );
}

/** ‹ and a screen's name while the name sits whole at its size, else ‹ `plain`, spoken as itself rather than "Back to Back"; `place` null is a screen with no title (sc-108272). */
export function NameOrBack({
  place,
  plain,
  onPress,
  off,
  fullSize = false,
  besideShown = false,
  focusable,
  testID,
}: {
  place: string | null;
  plain: string;
  onPress: () => void;
  off?: boolean | undefined;
  fullSize?: boolean;
  besideShown?: boolean;
  focusable?: boolean | undefined;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const back = pillBack(backScale(fontScale, useContext(TitleCap)));
  const name = useBackWord(place ?? plain, back, besideShown, { fullSize: true });
  const short = useBackWord(plain, back, besideShown, { fullSize });

  const shown = place != null && nameOrBack(back, name.word, name.room) === 'name';
  const heard = fullSize && place != null ? t('frame.backTo', { place }) : plain;

  return (
    <>
      {place != null && name.measure}
      {!shown && !fullSize && short.measure}
      <BackPill
        place={shown ? place : plain}
        heard={shown ? undefined : heard}
        off={off}
        back={back}
        size={shown || fullSize ? back.full : short.size}
        onPress={onPress}
        onLayout={shown ? name.onLayout : fullSize ? undefined : short.onLayout}
        focusable={focusable}
        testID={testID}
      />
    </>
  );
}

/** The Back pill with its word at `size`, sized by the caller; heard as `heard`, else "Back to" its word. */
export function BackPill({
  place,
  heard,
  back,
  size,
  onPress,
  onLayout,
  off = false,
  focusable = true,
  nativeID,
  testID,
}: {
  place: string;
  heard?: string | undefined;
  back: BackSizing;
  size: number;
  onPress: () => void;
  onLayout?: ((event: LayoutChangeEvent) => void) | undefined;
  off?: boolean | undefined;
  /** False for one drawn unseen, as `Pill`'s. */
  focusable?: boolean | undefined;
  nativeID?: string | undefined;
  testID?: string | undefined;
}) {
  const { t } = useTranslation();

  return (
    <Pressable
      nativeID={nativeID}
      onPress={onPress}
      onLayout={onLayout}
      disabled={off}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      accessible={focusable}
      focusable={focusable}
      accessibilityRole="button"
      accessibilityLabel={heard ?? t('frame.backTo', { place })}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <Glyph
        name="back"
        size={(back.glyph / back.least) * size}
        ink={off ? tokens.colorInkSecondary : tokens.colorInk}
        weight={2.4}
      />
      <Text
        key={size}
        size={size}
        weight="semibold"
        muted={off}
        allowFontScaling={false}
        numberOfLines={1}
        accessible={false}
      >
        {place}
      </Text>
    </Pressable>
  );
}

export function RoundButton({
  glyph,
  label,
  onPress,
  dot = false,
  testID,
  ref,
}: {
  glyph: GlyphName;
  label: string;
  onPress: () => void;
  dot?: boolean;
  testID?: string | undefined;
  ref?: Ref<ViewInstance> | undefined;
}) {
  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      hitSlop={tokens.spaceXxs}
      style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
    >
      <Glyph name={glyph} size={19} ink={tokens.colorInk} />
      {dot && <View style={styles.unread} />}
    </Pressable>
  );
}

type TileOf = Exclude<ShellSection, 'account' | 'personalisation'> | 'demo';

const TILES: Record<TileOf, { glyph: GlyphName; fill: string }> = {
  security: { glyph: 'shield', fill: tokens.optionTeal },
  notifications: { glyph: 'bell', fill: tokens.optionRose },
  organisation: { glyph: 'settings', fill: tokens.colorAccent },
  members: { glyph: 'users', fill: tokens.optionBlue },
  signInRules: { glyph: 'lock', fill: tokens.optionPurple },
  demo: { glyph: 'sparkle', fill: tokens.colorInk },
};

export function Tile({
  of,
  side = 36,
  initials,
}: {
  of: TileOf;
  side?: number;
  initials?: string | undefined;
}) {
  const tile = TILES[of];

  return (
    <View
      style={[
        styles.tile,
        {
          width: side,
          height: side,
          borderRadius: Math.round(side * 0.3),
          backgroundColor: tile.fill,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {of === 'organisation' && initials != null ? (
        <Text
          size={Math.max(12, Math.round(side * 0.38))}
          weight="bold"
          accessible={false}
          style={styles.white}
        >
          {initials}
        </Text>
      ) : (
        <Glyph
          name={tile.glyph}
          size={Math.round(side * 0.52)}
          ink={tokens.colorInkOnDark}
          weight={2.1}
        />
      )}
    </View>
  );
}

const AVATAR_TONES = [
  { fill: tokens.colorAccentTint, ink: tokens.colorAccentText },
  { fill: tokens.colorAttentionTint, ink: tokens.colorAttentionText },
  { fill: tokens.colorBrokenTint, ink: tokens.colorBrokenText },
  { fill: tokens.colorPausedTint, ink: tokens.colorPausedText },
  { fill: tokens.colorNeutralFill, ink: tokens.colorInk },
] as const;

/** A person's initials in a soft disc, toned by their place in the list, or a glyph when there are none; always beside their name. */
export function Avatar({
  initials,
  name,
  side = 40,
  tone = 0,
  glyph,
}: ({ initials: string; name?: never } | { name: string; initials?: never }) & {
  side?: number;
  tone?: number;
  glyph?: GlyphName | undefined;
}) {
  const look = AVATAR_TONES[tone % AVATAR_TONES.length] ?? AVATAR_TONES[0];
  const size = Math.max(12, Math.round(side * 0.36));

  return (
    <View
      style={[
        styles.avatar,
        { width: side, height: side, borderRadius: side / 2, backgroundColor: look.fill },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {glyph == null && name != null ? (
        <Initials name={name} size={size} weight="bold" style={{ color: look.ink }} />
      ) : glyph == null ? (
        <Text
          size={size}
          weight="bold"
          accessible={false}
          maxFontSizeMultiplier={capInDisc(side, size)}
          style={{ color: look.ink }}
        >
          {initials}
        </Text>
      ) : (
        <Glyph name={glyph} size={Math.round(side * 0.45)} ink={look.ink} weight={2.2} />
      )}
    </View>
  );
}

export type ChipKind = 'active' | 'pending' | 'suspended' | 'former' | 'built' | 'accent';

/** A state as a shape and a word: a dot for active, a half disc for waiting, two bars for suspended, a ring for gone. */
export function Chip({ word, kind }: { word: string; kind: ChipKind }) {
  const look = {
    active: { fill: tokens.colorCard, ink: tokens.colorInk, ring: tokens.colorBorder },
    pending: { fill: tokens.colorAttentionTint, ink: tokens.colorAttentionText },
    suspended: { fill: tokens.colorNeutralFill, ink: tokens.colorInkSecondary },
    former: { fill: tokens.colorNeutralFill, ink: tokens.colorInkSecondary },
    built: { fill: tokens.colorCard, ink: tokens.colorInkSecondary, ring: tokens.colorBorder },
    accent: { fill: tokens.colorAccentTint, ink: tokens.colorAccentText },
  }[kind];

  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: look.fill },
        'ring' in look && { borderWidth: 1, borderColor: look.ring },
      ]}
    >
      <ChipMark kind={kind} />
      <Text size={12.5} weight="semibold" style={{ color: look.ink }}>
        {word}
      </Text>
    </View>
  );
}

function ChipMark({ kind }: { kind: ChipKind }) {
  const hidden = {
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  } as const;

  if (kind === 'active') return <View {...hidden} style={styles.dot} />;
  if (kind === 'pending') return <View {...hidden} style={styles.half} />;
  if (kind === 'suspended')
    return (
      <View {...hidden} style={styles.bars}>
        <View style={styles.bar} />
        <View style={styles.bar} />
      </View>
    );
  if (kind === 'former') return <View {...hidden} style={styles.ring} />;

  return null;
}

export function RowsCard({
  children,
  inset = tokens.spaceXl,
}: {
  children: ReactNode[];
  inset?: number;
}) {
  return (
    <View style={styles.rows}>
      {children.map((child, index) => (
        <View key={index}>
          {index > 0 && <View style={[styles.hairline, { marginLeft: inset }]} />}
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: tokens.spaceXxl,
    borderRadius: CARD_RADIUS,
    backgroundColor: tokens.colorInset,
  },
  headWords: { gap: tokens.spaceXs },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  headTitle: { flex: 1, letterSpacing: TYPE.card * -0.01 },
  secondary: { color: tokens.colorInkSecondary },
  white: { color: tokens.colorInkOnDark },
  caps: {
    color: tokens.colorInkSecondary,
    letterSpacing: 12 * 0.08,
    paddingHorizontal: tokens.spaceXxs,
    marginBottom: tokens.spaceMd,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spaceSm,
  },
  pillFull: { alignSelf: 'stretch', paddingHorizontal: tokens.spaceXxl },
  pillFit: { alignSelf: 'flex-start', paddingHorizontal: 22 },
  pillQuiet: { paddingHorizontal: tokens.spaceXxs, minHeight: tokens.sizeHit },
  pillGrows: { borderRadius: tokens.radiusPill },
  pillWords: { textAlign: 'center' },
  heldFaces: { position: 'absolute', top: 0, opacity: 0 },
  pressed: { opacity: tokens.opacityPressed },
  stack: { gap: tokens.spaceMd },
  pairRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: tokens.spaceMd,
  },
  back: {
    alignSelf: 'flex-start',
    flexShrink: 1,
    maxWidth: '100%',
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: PILL_GAP,
    paddingVertical: PILL_ABOVE,
    paddingLeft: PILL_LEFT,
    paddingRight: PILL_RIGHT,
    borderRadius: tokens.radiusPill,
    backgroundColor: tokens.colorInset,
  },
  round: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.colorInset,
  },
  unread: {
    position: 'absolute',
    right: 11,
    top: 11,
    width: tokens.spaceSm,
    height: tokens.spaceSm,
    borderRadius: tokens.spaceXxs,
    backgroundColor: tokens.colorBroken,
    borderWidth: 1.5,
    borderColor: tokens.colorInset,
  },
  tile: { alignItems: 'center', justifyContent: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  chip: {
    alignSelf: 'flex-start',
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceXs,
    paddingHorizontal: tokens.spaceMd,
    borderRadius: 13,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.optionGreen },
  half: {
    width: 10,
    height: 5,
    marginTop: -2,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    backgroundColor: tokens.colorAttention,
  },
  bars: { flexDirection: 'row', gap: 2 },
  bar: { width: 2.5, height: 9, borderRadius: 1, backgroundColor: tokens.colorInkSecondary },
  ring: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 2,
    borderColor: tokens.colorInkSecondary,
  },
  rows: {
    borderRadius: CARD_RADIUS,
    backgroundColor: tokens.colorInset,
    paddingVertical: tokens.spaceXxs,
  },
  hairline: { height: 1, backgroundColor: tokens.colorBorder },
});
