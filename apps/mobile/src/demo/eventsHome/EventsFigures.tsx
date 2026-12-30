import { StyleSheet, View } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { Words, useStacked } from '../overviewStages/StageMarks.tsx';
import type { Speech } from '../todayHome/todayHomeSpeech.ts';
import type { Figures, Listed } from './eventsHomeRules.ts';
import { arrivedWords, comingWords, countAsOfWords, waitingWords } from './eventsHomeWords.ts';
import type { Goes } from './eventsPlaces.ts';
import { TextAction } from './EventsParts.tsx';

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
  const big = useStacked();
  const { t } = speech;
  if (figures.kind !== 'replies') {
    const words = arrivedWords(figures, speech);
    const asOf = old == null ? null : countAsOfWords(old, event, now, speech);

    return (
      <View
        style={[styles.arrivals, { paddingLeft: inset }]}
        accessible
        accessibilityLabel={asOf == null ? words : `${words}. ${asOf}.`}
        testID={`demo.eventsHome.arrivals.${event.id}`}
      >
        <Words size={14.5} weight="semibold" figures>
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
    <View
      style={[styles.replies, big && styles.stacked, { paddingLeft: inset }]}
      testID={`demo.eventsHome.replies.${event.id}`}
    >
      <TextAction
        ref={goes.from(comingKey)}
        label={coming}
        says={t('eventsScreen.comingOpens', { figure: coming, event: event.name })}
        size={14.5}
        onPress={() => goes.replies(event, 'coming', comingKey)}
        testID={`demo.eventsHome.coming.${event.id}`}
      />
      {!big && (
        <Words size={14.5} line={1.3} ink={tokens.colorInkTertiary}>
          ·
        </Words>
      )}
      <TextAction
        ref={goes.from(waitingKey)}
        label={waiting}
        says={t('eventsScreen.notRepliedOpens', { figure: waiting, event: event.name })}
        size={14.5}
        onPress={() => goes.replies(event, 'waiting', waitingKey)}
        testID={`demo.eventsHome.waiting.${event.id}`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  arrivals: { minHeight: tokens.sizeHit, justifyContent: 'center', gap: 1 },
  replies: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceSm,
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
});
