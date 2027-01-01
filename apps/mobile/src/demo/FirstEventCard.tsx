import type { TFunction } from 'i18next';
import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { Glyph } from '../components/Glyph.tsx';
import { tokens } from '../theme/tokens.ts';
import { CoverShapes } from './overviewStages/StageCover.tsx';
import { AtFirstLine, Words, useMarkSize, useStacked } from './overviewStages/StageMarks.tsx';
import { BOARD } from './overviewStages/overviewStagesTokens.ts';
import { Pressable } from './pressedRow.tsx';
import { Wording } from './WholeLine.tsx';

const ON = tokens.colorInkOnDark;

/** Nothing yet, for somebody who may create an event: the way to the first one, as Events and the Calendar have it. */
export function FirstEventCard({
  wide,
  last,
  t,
  createRef,
  onCreate,
  testID,
}: {
  wide: boolean;
  /** The third step, which is each page's own. */
  last: string;
  t: TFunction;
  createRef?: Ref<ViewInstance>;
  onCreate: () => void;
  testID: string;
}) {
  const big = useStacked();
  const disc = useMarkSize(28);
  const mark = useMarkSize(18);
  const steps = [t('eventsScreen.firstRunStepName'), t('eventsScreen.firstRunStepDefaults'), last];
  const create = t('eventsScreen.firstRunCreate');

  return (
    <View style={[styles.card, wide && styles.wide]} testID={testID}>
      <CoverShapes look="day" />
      <Wording
        size={24}
        line={1.2}
        weight="bold"
        ink={ON}
        tracking={-0.01}
        accessible
        heading
        style={styles.title}
      >
        {t('eventsScreen.firstRunTitle')}
      </Wording>
      <View style={styles.steps}>
        {steps.map((step, index) => (
          <View
            key={step}
            style={[styles.step, big && styles.fromTop]}
            accessible
            accessibilityLabel={`${index + 1}. ${step}`}
          >
            <AtFirstLine on={big} words={15.5} line={1.4} mark={disc}>
              <View style={[styles.number, { width: disc, height: disc, borderRadius: disc / 2 }]}>
                <Words size={14} line={1.1} weight="bold" ink={ON} maxFontSizeMultiplier={1.35}>
                  {String(index + 1)}
                </Words>
              </View>
            </AtFirstLine>
            <Words size={15.5} line={1.4} weight="medium" ink={ON} style={styles.grow}>
              {step}
            </Words>
          </View>
        ))}
      </View>
      <Pressable
        ref={createRef}
        onPress={onCreate}
        style={({ pressed }) => [styles.create, pressed && styles.pressed]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={create}
        testID={`${testID}.create`}
      >
        <Glyph name="plus" size={mark} ink={tokens.colorInk} weight={2.6} />
        <Words size={16} line={1.2} weight="semibold" style={styles.shrink}>
          {create}
        </Words>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  card: {
    gap: tokens.spaceXs,
    paddingVertical: tokens.spaceXxl,
    paddingHorizontal: 18,
    borderRadius: BOARD.radiusCover,
    backgroundImage: BOARD.coverFill,
    boxShadow: BOARD.coverShadow,
    overflow: 'hidden',
  },
  wide: { width: '100%', maxWidth: 620, paddingVertical: 24, paddingHorizontal: 28 },
  title: { marginBottom: tokens.spaceXs },
  steps: { gap: tokens.spaceHair },
  step: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  fromTop: { alignItems: 'flex-start' },
  number: {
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
});
