import { type ComponentProps, type ReactNode, type Ref, createContext, useContext } from 'react';
import {
  Platform,
  type StyleProp,
  StyleSheet,
  type TextStyle,
  View,
  type ViewInstance,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { Glyph, type GlyphName } from '../../components/Glyph.tsx';
import { Text, type TextHandle, type TextProps, TitleCap } from '../../components/Text.tsx';
import { titleWithInkRoom } from '../../components/titleWidth.ts';
import { capUnderTitle } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';
import { stacks, unitsKept } from './overviewStagesFit.ts';
import { LARGER_TEXT } from './overviewStagesRules.ts';
import { BOARD, type Jewel, jewelFill, tileFill } from './overviewStagesTokens.ts';

type Placed = (node: ViewInstance | null) => void;

/** Where a stage's main action and its card's heading tell the page they are, so the page can open with both in view, where Send invitations is, so it can be brought into view once the event is live, and where Needed to go live is, for a draft that no longer can. */
export const MainAction = createContext<Record<
  'action' | 'heading' | 'invite' | 'needed',
  Placed
> | null>(null);

/** How much a state grows the page's words over the device's own text size; 1 leaves them to the device. */
export const Grown = createContext(1);

export function useTextScale(): number {
  return useContext(Grown) * useWindowDimensions().fontScale;
}

export function useStacked(): boolean {
  return stacks(useTextScale());
}

/** A mark beside words that run to several lines stands at the middle of their first line, not of them all. */
export function AtFirstLine({
  on,
  words,
  line = 1.3,
  mark,
  inset = 0,
  children,
}: {
  on: boolean;
  words: number;
  line?: number;
  mark: number;
  inset?: number;
  children: ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  const size = words * useContext(Grown);
  const cap = useContext(TitleCap) ?? Infinity;
  const first = size * Math.min(fontScale, capUnderTitle(cap, size)) * line;

  return (
    <View style={on && { marginTop: inset + Math.max(0, Math.round((first - mark) / 2)) }}>
      {children}
    </View>
  );
}

const DOT_ROOM = 0.49;

/** Facts on one line with a dot between them. Where a fact goes to the next line its dot is left out, so no dot ends a line or starts one. */
export function DottedParts({
  parts,
  size,
  line = 1.35,
  ink = tokens.colorInkSecondary,
  weight = 'regular',
  after = weight,
  firstInk = ink,
}: {
  parts: readonly string[];
  size: number;
  line?: number;
  ink?: string;
  weight?: NonNullable<TextProps['weight']>;
  /** The weight of what follows the first part, where it is what tells two lines apart. */
  after?: NonNullable<TextProps['weight']>;
  firstInk?: string;
}) {
  const gap = Math.round(size * DOT_ROOM * Math.min(Math.max(useTextScale(), 1), 3));
  const words = { size, line, ink, weight, figures: true };
  const [only, ...more] = parts;

  if (only != null && more.length === 0) return <Words {...words}>{unitsKept(only)}</Words>;

  return (
    <View style={styles.clipped}>
      <View style={[styles.wrapped, { marginLeft: -gap }]}>
        {parts.map((part, index) => (
          <View key={part} style={[styles.part, { paddingLeft: gap }]}>
            {index > 0 && (
              <Words {...words} style={[styles.partDot, { width: gap }]}>
                ·
              </Words>
            )}
            <Words
              {...words}
              weight={index === 0 ? weight : after}
              ink={index === 0 ? firstInk : ink}
            >
              {unitsKept(part)}
            </Words>
          </View>
        ))}
      </View>
    </View>
  );
}

export function useMarkSize(size: number): number {
  return Math.round(size * Math.min(Math.max(useTextScale(), 1), LARGER_TEXT));
}

export function Words({
  size,
  line = 1.3,
  ink = tokens.colorInk,
  figures = false,
  tracking = 0,
  accessible = false,
  style,
  ...rest
}: Omit<TextProps, 'size' | 'style' | 'wholeLines'> & {
  size: number;
  line?: number;
  ink?: string;
  figures?: boolean;
  tracking?: number;
  style?: StyleProp<TextStyle>;
}) {
  const grown = useContext(Grown);

  return (
    <Text
      size={size * grown}
      wholeLines={line}
      // An Android text marked for the screen reader is a stop for the keyboard too, and TalkBack reads it unmarked.
      accessible={accessible && Platform.OS !== 'android'}
      style={[
        { color: ink },
        figures && styles.figures,
        tracking !== 0 && { letterSpacing: size * grown * tracking },
        style,
      ]}
      {...rest}
    />
  );
}

/** Words that give their pill or button its width, with the room Android needs for its last letter. */
export function PillWords({
  children,
  ...rest
}: Omit<ComponentProps<typeof Words>, 'children'> & { children: string }) {
  return <Words {...rest}>{titleWithInkRoom(children, Platform.OS)}</Words>;
}

/** The bar's own words, capped as the app's bars are so its row keeps its height. */
export function BarWords(props: Parameters<typeof Words>[0]) {
  return (
    <Grown.Provider value={1}>
      <Words maxFontSizeMultiplier={1.2} numberOfLines={1} {...props} />
    </Grown.Provider>
  );
}

const DRAWN = {
  seat: [
    { cx: 12, cy: 12, r: 4.5 },
    { cx: 12, cy: 3.2, r: 1.2 },
    { cx: 20.8, cy: 12, r: 1.2 },
    { cx: 12, cy: 20.8, r: 1.2 },
    { cx: 3.2, cy: 12, r: 1.2 },
  ],
  star: [
    {
      d: 'm12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z',
    },
  ],
  unsure: [{ d: 'M8.6 8.5a3.6 3.6 0 0 1 7 1.2c0 2.4-3.6 3.2-3.6 5.3' }, { d: 'M12 19.5h.01' }],
  failed: [
    { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z' },
    { d: 'M12 9v4' },
    { d: 'M12 17h.01' },
  ],
  missed: [{ cx: 12, cy: 12, r: 10 }, { d: 'm4.9 4.9 14.2 14.2' }],
  printer: [
    { d: 'M6 9V3h12v6' },
    { d: 'M5 9h14a2 2 0 0 1 2 2v6H3v-6a2 2 0 0 1 2-2z' },
    { d: 'M6 14h12v7H6z' },
  ],
  message: [{ d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }],
  held: [
    { d: 'M7 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z' },
    { d: 'M15 4h2a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z' },
  ],
  chart: [{ d: 'M3 3v18h18' }, { d: 'M18 17V9' }, { d: 'M13 17V5' }, { d: 'M8 17v-3' }],
  crew: [
    { cx: 18, cy: 15, r: 3 },
    { cx: 9, cy: 7, r: 4 },
    { d: 'M10 15H6a4 4 0 0 0-4 4v2' },
    { d: 'm21.7 16.4-.9-.3' },
    { d: 'm15.2 13.9-.9-.3' },
    { d: 'm16.6 18.7.3-.9' },
    { d: 'm19.1 12.2.3-.9' },
    { d: 'm19.6 18.7-.4-1' },
    { d: 'm16.8 12.3-.4-1' },
    { d: 'm14.3 16.6 1-.4' },
    { d: 'm20.7 13.8 1-.4' },
  ],
  queue: [
    { d: 'M8 6h13' },
    { d: 'M8 12h13' },
    { d: 'M8 18h13' },
    { d: 'M3.5 6h.01' },
    { d: 'M3.5 12h.01' },
    { d: 'M3.5 18h.01' },
  ],
  forward: [{ d: 'M5 4h14' }, { d: 'M12 20V9' }, { d: 'm7 13 5-5 5 5' }],
} as const;

export type StageGlyph = GlyphName | keyof typeof DRAWN;

export function Mark({
  name,
  size,
  ink,
  weight = 2,
}: {
  name: StageGlyph;
  size: number;
  ink: string;
  weight?: number;
}) {
  if (!(name in DRAWN))
    return <Glyph name={name as GlyphName} size={size} ink={ink} weight={weight} />;

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={ink}
      strokeWidth={weight}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {DRAWN[name as keyof typeof DRAWN].map((shape, index) =>
        'd' in shape ? (
          <Path key={index} d={shape.d} />
        ) : (
          <Circle key={index} cx={shape.cx} cy={shape.cy} r={shape.r} />
        ),
      )}
    </Svg>
  );
}

export function Dots({ size = 20, ink = tokens.colorInk }: { size?: number; ink?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {[5, 12, 19].map((x) => (
        <Circle key={x} cx={x} cy={12} r={1.9} fill={ink} />
      ))}
    </Svg>
  );
}

export function JewelDisc({
  jewel,
  glyph,
  size = 28,
  glyphSize = 15,
  weight = 2.4,
}: {
  jewel: Jewel;
  glyph: StageGlyph;
  size?: number;
  glyphSize?: number;
  weight?: number;
}) {
  const side = useMarkSize(size);
  const mark = useMarkSize(glyphSize);

  return (
    <View
      style={[
        styles.centred,
        { width: side, height: side, borderRadius: side / 2 },
        jewelFill(jewel),
      ]}
    >
      <Mark name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={weight} />
    </View>
  );
}

export function TintDisc({ glyph }: { glyph: StageGlyph }) {
  const side = useMarkSize(28);
  const mark = useMarkSize(16);

  return (
    <View
      style={[styles.centred, styles.tint, { width: side, height: side, borderRadius: side / 2 }]}
    >
      <Mark name={glyph} size={mark} ink={tokens.colorAccent} weight={2.2} />
    </View>
  );
}

export function Tile({
  glyph,
  colour = tokens.colorAccent,
  door = false,
}: {
  glyph: StageGlyph;
  colour?: string;
  door?: boolean;
}) {
  const side = useMarkSize(door ? 36 : 28);
  const mark = useMarkSize(door ? 19 : 15);

  return (
    <View
      style={[
        styles.centred,
        { width: side, height: side, borderRadius: door ? 11 : 8 },
        tileFill(colour),
        !door && styles.headingTile,
      ]}
    >
      <Mark name={glyph} size={mark} ink={tokens.colorInkOnDark} weight={2.1} />
    </View>
  );
}

export function Chevron({ small = false }: { small?: boolean }) {
  const size = useMarkSize(small ? 14 : 18);

  return <Glyph name="chevron" size={size} ink={BOARD.colorChevron} weight={small ? 2.4 : 2.2} />;
}

export function Hairline({ inset = 0 }: { inset?: number }) {
  return <View style={[styles.hairline, { marginLeft: inset }]} />;
}

export function StageCard({
  children,
  foot = 6,
  testID,
}: {
  children: ReactNode;
  foot?: number;
  testID?: string;
}) {
  return (
    <View style={[styles.card, styles.cardBody, { paddingBottom: foot }]} testID={testID}>
      {children}
    </View>
  );
}

export function CardHeading({
  glyph,
  title,
  said,
  end,
  under = false,
  titleRef,
  ref,
}: {
  glyph: StageGlyph;
  title: string;
  /** The title aloud, with what its end shows. */
  said?: string | undefined;
  end?: ReactNode;
  /** Its end is too long to stand beside the title at any size. */
  under?: boolean;
  /** The words, for a screen reader's focus. */
  titleRef?: Ref<TextHandle> | undefined;
  ref?: Placed | undefined;
}) {
  const stacked = useStacked();
  const tile = useMarkSize(28);
  const line = (
    <>
      <AtFirstLine on={stacked} words={17} mark={tile}>
        <Tile glyph={glyph} />
      </AtFirstLine>
      <Words
        ref={titleRef}
        size={17}
        weight="bold"
        tracking={-0.01}
        accessible
        accessibilityRole="header"
        accessibilityLabel={said}
        style={styles.grow}
      >
        {title}
      </Words>
    </>
  );
  if (!stacked && !under)
    return (
      <View ref={ref} collapsable={ref == null} style={styles.heading}>
        {line}
        {end}
      </View>
    );

  return (
    <View ref={ref} collapsable={ref == null} style={styles.headingStacked}>
      <View style={styles.headingLine}>{line}</View>
      {end != null && end !== false && <View style={styles.headingUnder}>{end}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  clipped: { overflow: 'hidden' },
  wrapped: { flexDirection: 'row', flexWrap: 'wrap' },
  part: { maxWidth: '100%' },
  partDot: { position: 'absolute', left: 0, top: 0, textAlign: 'center' },
  grow: { flex: 1, minWidth: 0 },
  figures: { fontVariant: ['tabular-nums'] },
  centred: { flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  tint: {
    marginVertical: -tokens.spaceXxs,
    marginLeft: -tokens.spaceXxs,
    backgroundColor: tokens.colorAccentTint,
  },
  headingTile: { marginLeft: -tokens.spaceXxs },
  hairline: { height: 1, backgroundColor: BOARD.colorHairline },
  card: {
    borderWidth: 1,
    borderColor: BOARD.colorHairline,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  cardBody: { paddingTop: tokens.spacePillEnd, paddingHorizontal: tokens.spaceXl },
  headingStacked: { marginBottom: tokens.spaceXs },
  headingLine: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceLg },
  headingUnder: { alignItems: 'flex-start', marginTop: tokens.spaceXs },
  heading: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    marginBottom: tokens.spaceXs,
  },
});
