import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { AtFirstLine, Words, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { unheard } from './CalendarMarks.tsx';
import { DOUBLED } from './CalendarParts.tsx';
import type { Speech } from './calendarSpeech.ts';

const STEP = 28;

/** Nothing to show yet, for somebody who may create an event: the way to the first one. */
export function FirstEvent({
  wide,
  speech: { t, story },
  onCreate,
}: {
  wide: boolean;
  speech: Speech;
  onCreate: () => void;
}) {
  const big = useStacked();
  const steps = [
    t('eventsScreen.firstRunStepName'),
    t('eventsScreen.firstRunStepDefaults'),
    story('seeItHere'),
  ];

  return (
    <View style={[styles.first, wide && styles.firstWide]} testID="calendar.first">
      <View {...unheard} style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={[styles.shape, styles.sun]} />
        <View style={[styles.shape, styles.rose]} />
        <View style={[StyleSheet.absoluteFill, styles.wash]} />
      </View>
      <Wording
        size={24}
        line={1.2}
        weight="bold"
        ink={tokens.colorInkOnDark}
        accessible
        heading
        style={styles.firstTitle}
      >
        {t('eventsScreen.firstRunTitle')}
      </Wording>
      <View style={styles.steps}>
        {steps.map((step, index) => (
          <View
            key={step}
            style={[styles.step, big && styles.stepBig]}
            accessible
            accessibilityLabel={`${index + 1}. ${step}`}
          >
            <AtFirstLine on={big} words={15.5} line={1.4} mark={STEP}>
              <View style={styles.disc}>
                <Words
                  size={14}
                  line={1}
                  weight="bold"
                  ink={tokens.colorInkOnDark}
                  allowFontScaling={false}
                >
                  {String(index + 1)}
                </Words>
              </View>
            </AtFirstLine>
            <Words
              size={15.5}
              line={1.4}
              weight="medium"
              ink={tokens.colorInkOnDark}
              style={styles.grow}
            >
              {step}
            </Words>
          </View>
        ))}
      </View>
      <Pressable
        onPress={onCreate}
        style={({ pressed }) => [styles.create, pressed && styles.pressed]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={t('eventsScreen.firstRunCreate')}
        testID="calendar.create"
      >
        <Glyph name="plus" size={18} ink={tokens.colorInk} weight={2.6} />
        <Words
          size={16}
          line={1.2}
          weight="semibold"
          maxFontSizeMultiplier={DOUBLED}
          style={styles.shrink}
        >
          {t('eventsScreen.firstRunCreate')}
        </Words>
      </Pressable>
    </View>
  );
}

const HALF = (side: number) =>
  `M${-side / 2} ${side / 4}A${side / 2} ${side / 2} 0 0 1 ${side / 2} ${side / 4}Z`;

const PIECES = [
  [44, 28, 'half', 22, -18, BOARD.colorSun],
  [214, 22, 'bar', 24, 24, '#8B6CD6'],
  [236, 70, 'half', 16, 200, '#D96C8A'],
  [222, 118, 'bar', 22, -40, BOARD.colorSun],
  [36, 104, 'bar', 20, 62, '#D96C8A'],
  [20, 62, 'half', 14, -70, '#3B7DD8'],
  [66, 128, 'half', 16, 150, '#8B6CD6'],
] as const;

const ARCS = [
  ['M87.6 49.5A48 48 0 0 1 112 27.5', BOARD.colorSun],
  ['M152.5 29.6A48 48 0 0 1 177.5 65.3', '#D96C8A'],
  ['M116.8 118.1A48 48 0 0 1 86.2 91.5', '#3B7DD8'],
] as const;

/** A clock at no hour in particular, with the day's parts round it. */
function NothingYet() {
  return (
    <Svg width={260} height={140} viewBox="0 0 260 140" {...unheard}>
      <Circle cx={130} cy={72} r={60} fill={tokens.colorAccentTint} />
      {PIECES.map(([x, y, shape, side, turn, fill]) => (
        <G key={`${x}.${y}`} transform={`translate(${x} ${y}) rotate(${turn})`}>
          {shape === 'half' ? (
            <Path d={HALF(side)} fill={fill} />
          ) : (
            <Rect x={-side / 2} y={-4} width={side} height={8} rx={4} fill={fill} />
          )}
        </G>
      ))}
      {ARCS.map(([d, stroke]) => (
        <Path key={d} d={d} fill="none" stroke={stroke} strokeWidth={5} strokeLinecap="round" />
      ))}
      <Circle cx={130} cy={76} r={38} fill="rgba(90,61,240,0.16)" />
      <Circle
        cx={130}
        cy={72}
        r={36}
        fill={tokens.colorCard}
        stroke={tokens.colorAccent}
        strokeWidth={5}
      />
      {[0, 90, 180, 270].map((turn) => (
        <G key={turn} transform={`rotate(${turn} 130 72)`}>
          <Rect x={128.5} y={43} width={3} height={7} rx={1.5} fill="#DBD4FC" />
        </G>
      ))}
      <Path
        d="M130 72V54M130 72L150 82"
        fill="none"
        stroke={tokens.colorInk}
        strokeWidth={4}
        strokeLinecap="round"
      />
      <Circle cx={130} cy={72} r={4.5} fill="#D96C8A" />
    </Svg>
  );
}

/** Nothing to show yet, for somebody who may not create an event. */
export function NoneYet({
  wide,
  organisation,
  speech: { story },
}: {
  wide: boolean;
  organisation: string;
  speech: Speech;
}) {
  const big = useStacked();

  return (
    <View style={[styles.none, wide && styles.firstWide]} testID="calendar.none">
      {!big && <NothingYet />}
      <Wording size={20} line={1.25} weight="bold" accessible heading style={styles.noneTitle}>
        {story('memberTitle')}
      </Wording>
      <Words
        size={15}
        line={1.45}
        ink={tokens.colorInkSecondary}
        accessible
        style={styles.noneLine}
      >
        {story('memberLine', { organisation })}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  first: {
    gap: tokens.spaceXs,
    paddingVertical: tokens.spaceXxl,
    paddingHorizontal: 18,
    borderRadius: BOARD.radiusCover,
    backgroundImage: BOARD.coverFill,
    boxShadow: BOARD.coverShadow,
    overflow: 'hidden',
  },
  firstWide: { width: '100%', maxWidth: 620, paddingVertical: 24, paddingHorizontal: 28 },
  shape: { position: 'absolute' },
  sun: {
    top: -40,
    right: -38,
    width: 72,
    height: 72,
    borderRadius: 36,
    opacity: 0.9,
    backgroundColor: BOARD.colorSun,
  },
  rose: {
    right: -26,
    bottom: -34,
    width: 52,
    height: 52,
    borderRadius: 26,
    opacity: 0.75,
    backgroundColor: BOARD.colorRose,
  },
  wash: { backgroundImage: BOARD.coverShade },
  firstTitle: { marginBottom: tokens.spaceXs },
  steps: { gap: tokens.spaceHair },
  step: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  stepBig: { alignItems: 'flex-start' },
  disc: {
    width: STEP,
    height: STEP,
    borderRadius: STEP / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  create: {
    minHeight: 48,
    maxWidth: '100%',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    marginTop: tokens.spaceMd,
    paddingHorizontal: 22,
    borderRadius: 24,
    backgroundColor: tokens.colorCard,
  },
  none: {
    alignItems: 'center',
    paddingTop: 22,
    paddingBottom: 26,
    paddingHorizontal: tokens.spaceXl,
    borderRadius: 20,
    backgroundColor: tokens.colorCard,
    boxShadow: '0 1px 2px rgba(13,13,18,0.05)',
  },
  noneTitle: { marginTop: tokens.spacePillEnd, textAlign: 'center' },
  noneLine: { maxWidth: 300, marginTop: tokens.spaceXs, textAlign: 'center' },
});
