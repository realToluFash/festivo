import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { hiddenBehind } from '../layerHooks.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import type { Speech } from '../todayHome/todayHomeSpeech.ts';
import type { Figures, Listed } from './eventsHomeRules.ts';
import { arrivedWords, comingWords, countAsOfWords, waitingWords } from './eventsHomeWords.ts';
import type { Goes } from './eventsPlaces.ts';
import { TextAction, useWidest } from './EventsParts.tsx';

const WORDS = 14.5;

/** An event's guests under it: its replies, each a way into its Guests, or how many are in once it is under way. */
export function EventFigures({
  event,
  figures,
  old,
  now,
  inset,
  speech,
  goes,
}: {
  event: Listed;
  figures: Figures;
  old: number | null;
  now: Date;
  inset: number;
  speech: Speech;
  goes: Goes;
}) {
  const { t } = speech;
  if (figures.kind !== 'replies') {
    const words = arrivedWords(figures, speech);
    const asOf = old == null ? null : countAsOfWords(old, event, now, speech);

    return (
      <View
        style={[styles.arrivals, asOf != null && styles.dated, { paddingLeft: inset }]}
        accessible
        accessibilityLabel={asOf == null ? words : `${words}. ${asOf}.`}
        testID={`demo.eventsHome.arrivals.${event.id}`}
      >
        <Words size={WORDS} weight="semibold" figures>
          {words}
        </Words>
        {asOf != null && (
          <Words size={13} weight="medium" ink={tokens.colorInkSecondary} figures>
            {asOf}
          </Words>
        )}
      </View>
    );
  }
  const [coming, waiting] = [
    comingWords(figures.coming, speech),
    waitingWords(figures.waiting, speech),
  ];
  const [comingKey, waitingKey] = [`coming.${event.id}`, `waiting.${event.id}`];

  return (
    <Beside
      joined={`${coming} · ${waiting}`}
      inset={inset}
      testID={`demo.eventsHome.replies.${event.id}`}
    >
      <TextAction
        ref={goes.from(comingKey)}
        label={coming}
        says={t('eventsScreen.comingOpens', { figure: coming, event: event.name })}
        size={WORDS}
        onPress={() => goes.replies(event, 'coming', comingKey)}
        testID={`demo.eventsHome.coming.${event.id}`}
      />
      <TextAction
        ref={goes.from(waitingKey)}
        label={waiting}
        says={t('eventsScreen.notRepliedOpens', { figure: waiting, event: event.name })}
        size={WORDS}
        onPress={() => goes.replies(event, 'waiting', waitingKey)}
        testID={`demo.eventsHome.waiting.${event.id}`}
      />
    </Beside>
  );
}

/** Two actions with a dot between them, or one under the other, and no dot, where a line does not hold both. */
function Beside({
  joined,
  inset,
  children: [first, second],
  testID,
}: {
  joined: string;
  inset: number;
  children: [ReactNode, ReactNode];
  testID: string;
}) {
  const big = useStacked();
  const [row, setRow] = useState(0);
  const { widest, measure } = useWidest([joined], WORDS, 'semibold');
  const room = row - inset - 2 * tokens.spaceSm;
  const under = big || (row > 0 && widest != null && widest > room);

  return (
    <View
      style={[styles.replies, under && styles.stacked, { paddingLeft: inset }]}
      onLayout={({ nativeEvent }) => setRow(nativeEvent.layout.width)}
      testID={testID}
    >
      {measure}
      {first}
      {!under && (
        <Words size={WORDS} line={1.3} ink={tokens.colorInkTertiary} {...hiddenBehind(true)}>
          ·
        </Words>
      )}
      {second}
    </View>
  );
}

const styles = StyleSheet.create({
  arrivals: { minHeight: tokens.sizeHit, justifyContent: 'center', gap: 1 },
  dated: { paddingVertical: 3 },
  replies: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: tokens.spaceSm,
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
});
