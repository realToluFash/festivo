import { type ComparedState } from '@soirely/api-client';
import { type ReactNode, type Ref, useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useWindowDimensions } from '../../layout/useWindowDimensions.ts';
import { Glyph, type GlyphName } from '../Glyph.tsx';
import { useReadOut } from '../ReadOut.tsx';
import { ShapeMark } from '../Summary.tsx';
import { TITLE_BESIDE_TAG, TitleBesideTag } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { useReducedMotion } from '../../reducedMotion.ts';
import { tokens } from '../../theme/tokens.ts';

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

export function RingMark({
  dashed = false,
  side = 14,
  ink,
}: {
  dashed?: boolean;
  side?: number;
  ink: string;
}) {
  return (
    <View {...hidden}>
      <Svg width={side} height={side} viewBox="0 0 24 24">
        <Circle
          cx={12}
          cy={12}
          r={9.6}
          fill="none"
          stroke={ink}
          strokeWidth={2.6}
          {...(dashed ? { strokeDasharray: '4 3.2' } : {})}
        />
      </Svg>
    </View>
  );
}

const FILL: Record<ComparedState, string | null> = {
  within: null,
  close: 'M12 12 L12 1.2 A10.8 10.8 0 0 1 22.8 12 Z',
  over_if_all_come: 'M12 12 L12 1.2 A10.8 10.8 0 0 1 12 22.8 Z',
  over: 'full',
};

/** sc-90's four states as one ring that fills: Within empty, Close a quarter, Over if all come a half, Over full. */
export function CeilingMark({
  state,
  side = 14,
  ink,
}: {
  state: ComparedState;
  side?: number;
  ink: string;
}) {
  const fill = FILL[state];

  return (
    <View {...hidden}>
      <Svg width={side} height={side} viewBox="0 0 24 24">
        {fill === 'full' && <Circle cx={12} cy={12} r={10.8} fill={ink} />}
        {fill != null && fill !== 'full' && <Path d={fill} fill={ink} />}
        <Circle cx={12} cy={12} r={9.6} fill="none" stroke={ink} strokeWidth={2.6} />
      </Svg>
    </View>
  );
}

/** A state as a shape and a word, amber unless Within; never colour alone (sc-90). */
export function StateTag({ state, word }: { state: ComparedState; word: string }) {
  const within = state === 'within';
  const ink = within ? tokens.colorInkSecondary : tokens.colorAttentionText;

  return (
    <Chip
      fill={within ? tokens.colorNeutralFill : tokens.colorAttentionTint}
      ink={ink}
      mark={<CeilingMark state={state} side={12} ink={ink} />}
      word={word}
    />
  );
}

export function UndoMark({ ink }: { ink: string }) {
  return (
    <View {...hidden}>
      <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
        <Path
          d="M3 7v6h6M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"
          stroke={ink}
          strokeWidth={2.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

function Chip({
  fill,
  ink,
  mark,
  word,
}: {
  fill: string;
  ink: string;
  mark: ReactNode;
  word: string;
}) {
  return (
    <View style={[styles.chip, { backgroundColor: fill }]}>
      {mark}
      <Text size={12.5} weight="semibold" style={{ color: ink }}>
        {word}
      </Text>
    </View>
  );
}

export function OverdueTag({ word }: { word: string }) {
  return (
    <Chip
      fill={tokens.colorAttentionTint}
      ink={tokens.colorAttentionText}
      mark={
        <View {...hidden}>
          <Glyph name="alert" size={13} ink={tokens.colorAttentionText} weight={2.4} />
        </View>
      }
      word={word}
    />
  );
}

export function Amount({ text, quiet = false }: { text: string; quiet?: boolean }) {
  return (
    <Text
      size={15}
      weight={quiet ? 'medium' : 'semibold'}
      accessible={false}
      style={[styles.amount, quiet && styles.secondary]}
    >
      {text}
    </Text>
  );
}

export function MarkWord({ mark, word }: { mark: ReactNode; word: string }) {
  return (
    <View style={styles.markWord}>
      {mark}
      <Text size={15} weight="medium" accessible={false} style={styles.secondary}>
        {word}
      </Text>
    </View>
  );
}

/** B's row, as Row draws it, with a tag of the budget's own beside the title: its label read before its value. */
export function MoneyRow({
  title,
  line,
  more,
  value,
  quiet = false,
  trail,
  tag,
  lead,
  opens = false,
  lit = false,
  action,
  hint,
  onPress,
  testID,
  ref,
}: {
  title: string;
  line?: string | undefined;
  more?: string | undefined;
  value?: string | undefined;
  quiet?: boolean;
  trail?: ReactNode;
  tag?: { node: ReactNode; word: string } | undefined;
  lead?: ReactNode;
  opens?: boolean;
  lit?: boolean;
  /** A button at the row's end, as Undo: the words one stop, the button its own. */
  action?: ReactNode;
  /** What pressing the row does, when its words alone do not say (Due next's Mark paid). */
  hint?: string | undefined;
  onPress?: (() => void) | undefined;
  testID?: string;
  ref?: Ref<ViewInstance> | undefined;
}) {
  const named = value == null ? title : `${title}: ${value}`;
  const label = [named, tag?.word, line, more].filter(Boolean).join('. ');
  const box = [styles.row, { minHeight: line == null ? 52 : 64 }, lit && styles.lit];
  const stacked = atAccessibilitySizes(useWindowDimensions().fontScale);
  const ends = trail ?? (value == null ? null : <Amount text={value} quiet={quiet} />);
  const end = stacked ? null : ends;
  const inner = (
    <>
      <View style={styles.titleRow}>
        <Text
          size={16}
          weight="semibold"
          wholeLines={1.3}
          accessible={false}
          style={styles.rowTitle}
        >
          {title}
        </Text>
        {tag?.node}
      </View>
      {line != null && (
        <Text
          size={14}
          weight="medium"
          wholeLines={1.4}
          accessible={false}
          style={styles.secondary}
        >
          {line}
        </Text>
      )}
      {more != null && (
        <Text
          size={14}
          weight="medium"
          wholeLines={1.4}
          accessible={false}
          style={styles.secondary}
        >
          {more}
        </Text>
      )}
      {stacked && ends != null && <View style={styles.endUnder}>{ends}</View>}
    </>
  );

  if (action != null)
    return (
      <View style={box} testID={testID}>
        {lead}
        <View style={styles.words} accessible accessibilityLabel={label}>
          {inner}
        </View>
        {end}
        {action}
      </View>
    );

  const words = (
    <>
      {lead}
      <View style={styles.words}>{inner}</View>
      {end}
      {opens && <Glyph name="chevron" size={17} ink={tokens.colorInkTertiary} weight={2.3} />}
    </>
  );

  if (onPress == null)
    return (
      <View style={box} accessible accessibilityLabel={label} testID={testID}>
        {words}
      </View>
    );

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      style={({ pressed }) => [...box, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      testID={testID}
    >
      {words}
    </Pressable>
  );
}

export function CapsHead({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <TitleBesideTag
      style={styles.caps}
      title={
        <Text
          size={12.5}
          weight="semibold"
          accessibilityRole="header"
          style={[styles.capsTitle, styles.secondary]}
        >
          {title.toUpperCase()}
        </Text>
      }
      tag={right != null && <View style={styles.capsRight}>{right}</View>}
    />
  );
}

export function Strip({ words }: { words: string }) {
  useReadOut(words);

  return (
    <View style={styles.strip}>
      <View style={styles.stripRing} {...hidden} />
      <Text size={14.5} weight="semibold" style={styles.grow}>
        {words}
      </Text>
    </View>
  );
}

export function PlanLine({ text }: { text: string }) {
  return (
    <View style={styles.plan}>
      <Text size={14.5} weight="medium" style={styles.planText}>
        {text}
      </Text>
    </View>
  );
}

/** `status`: a line that appears as the connection changes, read out politely as it does (WCAG 4.1.3). */
export function InfoLine({
  text,
  glyph = 'info',
  status = false,
}: {
  text: string;
  glyph?: GlyphName;
  status?: boolean;
}) {
  useReadOut(status ? text : null);

  return (
    <View style={styles.info}>
      <View style={styles.infoMark} {...hidden}>
        <Glyph name={glyph} size={15} ink={tokens.colorInkSecondary} weight={2.1} />
      </View>
      <Text size={14} weight="medium" style={[styles.grow, styles.secondary, styles.infoText]}>
        {text}
      </Text>
    </View>
  );
}

export function AlertBox({ text }: { text: string }) {
  useReadOut(text, { interrupts: true });

  return (
    <View style={styles.alert} accessibilityRole="alert">
      <View style={styles.infoMark} {...hidden}>
        <Glyph name="alert" size={16} ink={tokens.colorBrokenText} weight={2.3} />
      </View>
      <Text size={14.5} weight="semibold" style={[styles.grow, styles.broken, styles.alertText]}>
        {text}
      </Text>
    </View>
  );
}

export function LiveLine({ words }: { words: string }) {
  return (
    <View style={styles.liveLine}>
      <View style={[styles.liveDot, styles.liveLineDot]} {...hidden} />
      <Text size={14.5} weight="medium" style={[styles.grow, styles.liveText]}>
        {words}
      </Text>
    </View>
  );
}

const WASH_MS = 1600;

/** What a change saved elsewhere moved washes Tint for 1.6 s, as the demo's `live_update`; with Reduce motion nothing moves. */
export function Wash({ on, children }: { on: number | null; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (on == null || reduced) return undefined;
    fade.setValue(1);
    const run = Animated.timing(fade, {
      toValue: 0,
      delay: WASH_MS,
      duration: tokens.motionBase,
      useNativeDriver: true,
    });
    run.start();
    return () => {
      run.stop();
      fade.setValue(0);
    };
  }, [on, reduced, fade]);

  return (
    <View>
      <Animated.View pointerEvents="none" style={[styles.wash, { opacity: fade }]} />
      {children}
    </View>
  );
}

export function LiveMark({ word }: { word: string }) {
  return (
    <View style={styles.live}>
      <View style={styles.liveDot} {...hidden} />
      <Text size={14} weight="semibold">
        {word}
      </Text>
    </View>
  );
}

export function PaidMark() {
  return <ShapeMark kind="yes" side={22} ink={tokens.colorInkOnDark} />;
}

const styles = StyleSheet.create({
  wash: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: -10,
    right: -10,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBrokenText },
  chip: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 0,
    gap: 5,
    paddingLeft: 7,
    paddingRight: 9,
    borderRadius: 12,
  },
  pressed: { opacity: tokens.opacityPressed },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg, paddingVertical: 11 },
  lit: {
    marginHorizontal: -10,
    paddingHorizontal: 10,
    borderRadius: tokens.radiusRow,
    backgroundColor: tokens.colorAccentTint,
  },
  words: { flex: 1, minWidth: 0, gap: 3 },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 4,
  },
  rowTitle: { ...TITLE_BESIDE_TAG },
  amount: { fontVariant: ['tabular-nums'], flexShrink: 0, textAlign: 'right' },
  endUnder: { alignSelf: 'flex-start', paddingTop: 2 },
  markWord: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexShrink: 0 },
  caps: {
    minHeight: 36,
    alignContent: 'center',
    justifyContent: 'space-between',
    paddingTop: tokens.spaceXs,
  },
  capsTitle: { ...TITLE_BESIDE_TAG, letterSpacing: 12.5 * 0.08 },
  capsRight: { flexShrink: 0, maxWidth: '100%' },
  strip: {
    minHeight: tokens.sizeHit,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceXs,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: tokens.colorAttentionTint,
  },
  stripRing: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: tokens.colorAttention,
  },
  plan: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceLg,
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 14,
    backgroundColor: tokens.colorInset,
  },
  planText: { flexBasis: 200, flexGrow: 1, lineHeight: 14.5 * 1.45 },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  infoMark: { marginTop: 2 },
  infoText: { lineHeight: 14 * 1.45 },
  alert: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceMd,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: tokens.colorBrokenTint,
  },
  alertText: { lineHeight: 14.5 * 1.45 },
  live: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  liveLine: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  liveLineDot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  liveText: { lineHeight: 14.5 * 1.4 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tokens.marks.done.fill },
});
