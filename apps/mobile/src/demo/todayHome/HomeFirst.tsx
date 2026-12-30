import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { tokens } from '../../theme/tokens.ts';
import { PillButton } from '../coverEditor/CoverEditorKit.tsx';
import {
  AtFirstLine,
  CardHeading,
  Hairline,
  StageCard,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Wording } from '../WholeLine.tsx';
import { unheard } from './HomeParts.tsx';
import type { Speech } from './todayHomeSpeech.ts';

const STEPS = ['name', 'place', 'live'] as const;
/** The board's own ends of the picture's small shapes. */
const ROSE = '#D96C8A';
const SKY = '#3B7DD8';
const LILAC = '#8B6CD6';

function Step({ step, number, speech }: { step: string; number: string; speech: Speech }) {
  const big = useStacked();
  const side = useMarkSize(32);
  const title = speech.t(`todayScreen.firstStep.${step}Title`);
  const line = speech.t(`todayScreen.firstStep.${step}Body`);

  return (
    <View
      style={[styles.step, big && styles.fromTop]}
      accessible
      accessibilityLabel={`${number}. ${title}. ${line}`}
      testID={`demo.todayHome.step.${step}`}
    >
      <AtFirstLine on={big} words={16} mark={side}>
        <View style={[styles.number, { width: side, height: side }]}>
          <Words size={15} line={1.2} weight="bold" ink={tokens.colorAccent}>
            {number}
          </Words>
        </View>
      </AtFirstLine>
      <View style={styles.words}>
        <Wording size={16} weight="semibold">
          {title}
        </Wording>
        <Words size={14} line={1.35} ink={tokens.colorInkSecondary}>
          {line}
        </Words>
      </View>
    </View>
  );
}

/** Nothing yet, for somebody who may create an event: the way to the first one. */
export function FirstSteps({ speech, onCreate }: { speech: Speech; onCreate: () => void }) {
  const { t } = speech;

  return (
    <View style={styles.steps}>
      <StageCard testID="demo.todayHome.first">
        <CardHeading glyph="sparkle" title={t('todayScreen.firstTitle')} />
        <View style={styles.intro}>
          <Words size={15} line={1.45} ink={tokens.colorInkSecondary} accessible>
            {t('todayScreen.firstIntro')}
          </Words>
        </View>
        {STEPS.map((step, index) => (
          <Fragment key={step}>
            {index > 0 && <Hairline />}
            <Step
              step={step}
              number={t('todayScreen.stepNumber', { n: index + 1 })}
              speech={speech}
            />
          </Fragment>
        ))}
        <View style={styles.start}>
          <PillButton
            label={t('todayScreen.startFirst')}
            kind="primary"
            glyph="plus"
            onPress={onCreate}
            testID="demo.todayHome.create"
          />
        </View>
      </StageCard>
    </View>
  );
}

const half = (side: number) =>
  `M${-side / 2} ${side / 4}A${side / 2} ${side / 2} 0 0 1 ${side / 2} ${side / 4}Z`;

const PIECES = [
  [44, 28, 'half', 22, -18, BOARD.colorSun],
  [214, 22, 'bar', 24, 24, LILAC],
  [236, 70, 'half', 16, 200, ROSE],
  [222, 118, 'bar', 22, -40, BOARD.colorSun],
  [36, 104, 'bar', 20, 62, ROSE],
  [20, 62, 'half', 14, -70, SKY],
  [66, 128, 'half', 16, 150, LILAC],
] as const;

const ARCS = [
  ['M87.6 49.5A48 48 0 0 1 112 27.5', BOARD.colorSun],
  ['M152.5 29.6A48 48 0 0 1 177.5 65.3', ROSE],
  ['M116.8 118.1A48 48 0 0 1 86.2 91.5', SKY],
] as const;

function NoEventsPicture() {
  return (
    <Svg width={260} height={140} viewBox="0 0 260 140" {...unheard}>
      <Circle cx={130} cy={72} r={60} fill={tokens.colorAccentTint} />
      {PIECES.map(([x, y, shape, side, turn, fill]) => (
        <G key={`${x}.${y}`} transform={`translate(${x} ${y}) rotate(${turn})`}>
          {shape === 'half' ? (
            <Path d={half(side)} fill={fill} />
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
      <Circle cx={130} cy={72} r={4.5} fill={ROSE} />
    </Svg>
  );
}

/** Nothing yet, for somebody who may not create an event: who can, and where theirs will be. */
export function NoEventsYet({ organisation, speech }: { organisation: string; speech: Speech }) {
  const big = useStacked();
  const { story } = speech;

  return (
    <View style={styles.none} testID="demo.todayHome.noEvents">
      {!big && <NoEventsPicture />}
      <Wording
        size={20}
        line={1.25}
        weight="bold"
        tracking={-0.01}
        accessible
        heading
        style={styles.noneTitle}
      >
        {story('noEvents')}
      </Wording>
      <Words
        size={15}
        line={1.45}
        ink={tokens.colorInkSecondary}
        accessible
        style={styles.noneLine}
      >
        {story('noEventsLine', { organisation })}
      </Words>
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { width: '100%', maxWidth: 560 },
  intro: { marginBottom: tokens.spaceXs },
  step: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceSm,
  },
  fromTop: { alignItems: 'flex-start' },
  number: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.spaceMd,
    backgroundColor: tokens.colorAccentTint,
  },
  words: { flex: 1, minWidth: 0, gap: 1 },
  start: { alignItems: 'flex-start', paddingVertical: tokens.spaceMd },
  none: {
    width: '100%',
    maxWidth: 620,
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
