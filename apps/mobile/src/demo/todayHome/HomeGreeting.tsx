import type { Ref } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { CoverShapes } from '../overviewStages/StageCover.tsx';
import { Words } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Wording } from '../WholeLine.tsx';

const ON = tokens.colorInkOnDark;

/** The day, the reader by name, then a line or two about the day: the counts together, and what starts next on a line of its own. */
export function HomeGreeting({
  phone,
  day,
  hello,
  counts = [],
  next,
  ref,
}: {
  phone: boolean;
  day: string;
  hello: string;
  counts?: readonly string[];
  next: string | null;
  ref?: Ref<ViewInstance>;
}) {
  return (
    <View style={styles.shadow} testID="demo.todayHome.greeting">
      <View style={[styles.cover, phone ? styles.phone : styles.wide]}>
        <CoverShapes look={phone ? 'tall' : 'across'} />
        <Words
          size={12.5}
          weight="semibold"
          ink={ON}
          tracking={0.06}
          accessible
          accessibilityLabel={day}
        >
          {day.toLocaleUpperCase()}
        </Words>
        <View ref={ref} accessible accessibilityRole="header" accessibilityLabel={hello}>
          <Wording size={phone ? 26 : 28} line={1.15} weight="bold" ink={ON} tracking={-0.02}>
            {hello}
          </Wording>
        </View>
        {counts.length > 0 && (
          <View
            style={[styles.counts, phone ? styles.countsPhone : styles.countsWide]}
            accessible
            accessibilityLabel={`${counts.join('. ')}.`}
            testID="demo.todayHome.counts"
          >
            {counts.map((count, index) => (
              <Words key={count} size={15} line={1.4} weight="bold" ink={ON} figures>
                {index < counts.length - 1 ? `${count}\u00a0· ` : `${count}.`}
              </Words>
            ))}
          </View>
        )}
        {next != null && (
          <Words
            size={15}
            line={1.4}
            ink={ON}
            accessible
            style={phone ? styles.nextPhone : styles.countsWide}
          >
            {next}
          </Words>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: { borderRadius: BOARD.radiusCover, boxShadow: BOARD.coverShadow },
  cover: {
    gap: tokens.spaceXxs,
    borderRadius: BOARD.radiusCover,
    overflow: 'hidden',
    backgroundColor: tokens.coverParty,
    backgroundImage: BOARD.coverFill,
  },
  phone: { padding: 18 },
  wide: { paddingVertical: tokens.spaceXxl, paddingHorizontal: tokens.space4xl },
  counts: { flexDirection: 'row', flexWrap: 'wrap' },
  countsPhone: { maxWidth: 260 },
  countsWide: { maxWidth: 560 },
  nextPhone: { maxWidth: 236 },
});
