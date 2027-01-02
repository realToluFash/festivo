import { type Ref, useState } from 'react';
import { StyleSheet, View, type ViewInstance, useWindowDimensions } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { EventMark, unheard } from './HomeParts.tsx';
import type { HomeEvent } from './todayHomeSample.ts';
import type { Speech } from './todayHomeSpeech.ts';
import { alsoLiveWords } from './todayHomeWords.ts';

const NAME_LINES = 2;

/** What else is on, over Now on a phone: it takes the page to Your events. No name is cut, so where it does not go in two lines beside that, that goes under it. */
export function HomeAlso({
  others,
  speech,
  rowRef,
  onPress,
}: {
  others: readonly HomeEvent[];
  speech: Speech;
  rowRef?: Ref<ViewInstance>;
  onPress: () => void;
}) {
  const big = useStacked();
  const { width, fontScale } = useWindowDimensions();
  const dot = useMarkSize(8);
  const down = useMarkSize(16);
  const [tallAt, setTallAt] = useState<string | null>(null);
  const { event, over, words, said } = alsoLiveWords(others, speech);
  const drawnAt = [width, fontScale, over, words].join('|');
  const under = big || tallAt === drawnAt;
  const within = (most: number) => ({
    onTextLayout: ({ nativeEvent }: { nativeEvent: { lines: readonly unknown[] } }) => {
      if (nativeEvent.lines.length > most) setTallAt(drawnAt);
    },
  });
  const look = { size: 15, line: 1.25, weight: 'bold', children: words } as const;
  const leads = (
    <View style={[styles.leads, under && styles.shrink]}>
      <Wording
        size={14}
        line={1.2}
        weight="semibold"
        ink={tokens.colorAccent}
        style={styles.shrink}
      >
        {speech.t('todayScreen.yourEvents')}
      </Wording>
      <Glyph name="down" size={down} ink={tokens.colorAccent} weight={2.4} />
    </View>
  );

  return (
    <Pressable
      ref={rowRef}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={said}
      testID="demo.todayHome.also"
    >
      <View style={styles.line}>
        <View {...unheard} style={[styles.dot, { width: dot, height: dot }]} />
        {event != null && <EventMark event={event} side={28} round={9} />}
        <View style={styles.words}>
          {over != null && (
            <Words
              size={12.5}
              weight="semibold"
              ink={tokens.colorInkSecondary}
              {...(!under && within(1))}
            >
              {over}
            </Words>
          )}
          {big ? <Wording {...look} /> : <Words {...look} {...(!under && within(NAME_LINES))} />}
        </View>
        {!under && leads}
      </View>
      {under && <View style={styles.under}>{leads}</View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  row: {
    minHeight: 56,
    justifyContent: 'center',
    gap: tokens.spaceXxs,
    paddingVertical: tokens.spaceSm,
    paddingLeft: tokens.spacePillEnd,
    paddingRight: tokens.spaceLg,
    borderRadius: BOARD.radiusCard,
    backgroundColor: tokens.colorCard,
    boxShadow: BOARD.shadowCard,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  dot: { flexShrink: 0, borderRadius: tokens.radiusPill, backgroundColor: tokens.colorBroken },
  words: { flex: 1, minWidth: 0, gap: 1 },
  leads: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  under: { flexDirection: 'row', justifyContent: 'flex-end' },
});
