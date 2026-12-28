import type { SeatingPlan } from '@soirely/api-client';
import type { Ref } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { useReadOut } from '../../components/ReadOut.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { EventNamed } from '../overviewStages/EventNamed.tsx';
import { PillWords, Words } from '../overviewStages/StageMarks.tsx';
import { INK2, InfoLine, Pill, shared } from './SeatingRoomParts.tsx';
import { type PlanCounts, seatsNeeded } from './seatingRoomRules.ts';
import { useSpeech } from './SeatingRoomSpeech.tsx';
import { useTold } from './seatingInEvent.ts';
import { story, tied } from './seatingRoomWords.ts';

const TITLE_ID = 'demo.seatingRoom.titled';
const EVENT_ID = 'demo.seatingRoom.named';
const PRINT_ID = 'demo.seatingRoom.prints';

export function Title({
  titleRef,
  named = true,
  onNamed,
  onPrint,
}: {
  titleRef: Ref<TextHandle>;
  /** Not while the frame has the event under the bar. */
  named?: boolean;
  onNamed?: (event: LayoutChangeEvent) => void;
  onPrint?: (() => void) | undefined;
}) {
  const { t, language } = useSpeech();
  const { event } = useTold();

  return (
    <View experimental_accessibilityOrder={named ? [TITLE_ID, EVENT_ID, PRINT_ID] : undefined}>
      {named && (
        <View nativeID={EVENT_ID}>
          <EventNamed
            event={event}
            language={language}
            onLayout={onNamed}
            testID="demo.seatingRoom.event"
          />
        </View>
      )}
      <View style={styles.title}>
        <PillWords
          ref={titleRef}
          nativeID={TITLE_ID}
          size={28}
          line={1.15}
          weight="bold"
          tracking={-0.02}
          accessible
          accessibilityRole="header"
          accessibilityLabel={t('eventNav.seating')}
          style={shared.shrink}
        >
          {t('eventNav.seating')}
        </PillWords>
        {onPrint != null && (
          <View nativeID={PRINT_ID}>
            <Pill
              kind="tint"
              size={15}
              glyph="print"
              label={t('seatingPrint.print')}
              onPress={onPrint}
              testID="demo.seatingRoom.print"
            />
          </View>
        )}
      </View>
    </View>
  );
}

function Bone({ width, height }: { width: number; height: number }) {
  return <View style={[styles.bone, { width, height, borderRadius: height / 2 }]} />;
}

export function Loading() {
  const { t } = useSpeech();
  const words = t('seating.loading');
  useReadOut(words);

  return (
    <View
      style={styles.bones}
      accessible
      accessibilityLabel={words}
      testID="demo.seatingRoom.loading"
    >
      <Bone width={150} height={30} />
      <Bone width={280} height={14} />
      {[220, 96, 180].map((height) => (
        <View key={height} style={[shared.card, styles.boneCard, { height }]}>
          <Bone width={180} height={16} />
          <Bone width={260} height={12} />
          <Bone width={220} height={12} />
        </View>
      ))}
    </View>
  );
}

export function Summary({
  plan,
  counts,
  views,
}: {
  plan: SeatingPlan;
  counts: PlanCounts;
  views: boolean;
}) {
  const { t } = useSpeech();
  const tables = t('seating.summaryTables', { count: plan.counts.tables });
  const seated = t('seating.summarySeated', { count: counts.coming, seated: counts.seated });
  const free = t('seating.summaryFree', { count: counts.free });
  const needed = seatsNeeded(counts);
  const share = counts.coming === 0 ? 0 : counts.seated / counts.coming;

  return (
    <View style={styles.summary}>
      <Words
        size={15}
        ink={INK2}
        figures
        accessible
        accessibilityLabel={t('seating.summaryLine', { tables, seated, free })}
        testID="demo.seatingRoom.summary"
      >
        {tied(`${tables} · `)}
        <Words size={15} weight="semibold" figures>
          {seated}
        </Words>
        {tied(` · ${free}`)}
      </Words>
      <View style={styles.track}>
        <View style={[styles.done, { width: `${Math.round(share * 100)}%` }]} />
      </View>
      {views && <InfoLine words={t('seating.readOnly')} testID="demo.seatingRoom.readOnly" />}
      {needed > 0 && (
        <InfoLine
          words={story(t, 'seatsNeeded', {
            count: needed,
            guests: story(t, 'guestCount', { count: counts.coming }),
          })}
          testID="demo.seatingRoom.needed"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    minHeight: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
    rowGap: 4,
  },
  summary: { gap: 4 },
  track: {
    height: 6,
    marginTop: 4,
    overflow: 'hidden',
    borderRadius: 3,
    backgroundColor: tokens.colorNeutralFill,
  },
  done: { height: 6, borderRadius: 3, backgroundColor: tokens.colorAccent },
  bones: { gap: 12, paddingTop: 8 },
  bone: { backgroundColor: LOOK.soft },
  boneCard: { gap: 12, padding: 16 },
});
