import { Fragment, type Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { ClockPicture } from '../correctTimes/HoursPicture.tsx';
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
import { Wording } from '../WholeLine.tsx';
import type { Speech } from './todayHomeSpeech.ts';

const STEPS = ['name', 'place', 'live'] as const;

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
export function FirstSteps({
  speech,
  createRef,
  onCreate,
}: {
  speech: Speech;
  createRef: Ref<ViewInstance>;
  onCreate: () => void;
}) {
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
            ref={createRef}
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

/** Nothing yet, for somebody who may not create an event: who can, and where theirs will be. */
export function NoEventsYet({ organisation, speech }: { organisation: string; speech: Speech }) {
  const big = useStacked();
  const { story } = speech;

  return (
    <View style={styles.none} testID="demo.todayHome.noEvents">
      {!big && <ClockPicture width={260} />}
      <Wording
        size={20}
        line={1.25}
        weight="bold"
        tracking={-0.01}
        accessible
        heading
        centred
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
  noneTitle: { marginTop: tokens.spacePillEnd },
  noneLine: { maxWidth: 300, marginTop: tokens.spaceXs, textAlign: 'center' },
});
