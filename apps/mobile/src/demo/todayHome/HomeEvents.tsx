import type { Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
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
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { CardLink, EventMark, StatePill, unheard } from './HomeParts.tsx';
import type { Opens } from './homePlaces.ts';
import { type Card, cardsOf, shareOf } from './todayHomeRules.ts';
import type { HomeEvent } from './todayHomeSample.ts';
import type { Speech } from './todayHomeSpeech.ts';
import { cardWords } from './todayHomeWords.ts';

function EventRow({
  card,
  now,
  speech,
  opens,
}: {
  card: Card;
  now: Date;
  speech: Speech;
  opens: Opens;
}) {
  const big = useStacked();
  const mark = useMarkSize(40);
  const { event, count: counted, line: told } = card;
  const { name, dates, count, finalWeek, line, said } = cardWords(card, now, speech);
  const share = shareOf(told);

  return (
    <Pressable
      ref={opens.from(`event.${event.id}`)}
      onPress={() => opens.event(event, `event.${event.id}`)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={said}
      testID={`demo.todayHome.event.${event.id}`}
    >
      <AtFirstLine on={big} words={16} line={1.35} mark={mark}>
        <EventMark event={event} side={40} round={12} />
      </AtFirstLine>
      <View style={styles.words}>
        {big ? (
          <Wording size={16} line={1.35} weight="semibold">
            {name}
          </Wording>
        ) : (
          <Words size={16} line={1.35} weight="semibold" numberOfLines={1}>
            {name}
          </Words>
        )}
        <View style={styles.facts}>
          <Words size={13.5} line={1.35} ink={tokens.colorInkSecondary} figures>
            {dates}
          </Words>
          <StatePill tone={counted.kind === 'live' ? 'live' : 'plain'}>{count}</StatePill>
          {finalWeek != null && <StatePill tone="soon">{finalWeek}</StatePill>}
        </View>
        {line != null && (
          <Words size={13.5} line={1.35} ink={tokens.colorInkSecondary} figures>
            {line}
          </Words>
        )}
        {share != null && (
          <View {...unheard} style={styles.track} testID={`demo.todayHome.bar.${event.id}`}>
            <View
              style={[
                styles.done,
                { width: `${Math.min(1, share) * 100}%`, backgroundColor: event.colours[0] },
              ]}
            />
          </View>
        )}
      </View>
    </Pressable>
  );
}

export function HomeEvents({
  events,
  now,
  speech,
  opens,
  titleRef,
}: {
  events: readonly HomeEvent[];
  now: Date;
  speech: Speech;
  opens: Opens;
  titleRef?: Ref<TextHandle>;
}) {
  const { t } = speech;

  return (
    <StageCard testID="demo.todayHome.events">
      <CardHeading
        glyph="events"
        title={t('todayScreen.yourEvents')}
        titleRef={titleRef}
        end={
          <CardLink
            label={t('todayScreen.allEvents')}
            onPress={opens.events}
            testID="demo.todayHome.allEvents"
          />
        }
      />
      {cardsOf(events, now).map((card, index) => (
        <View key={card.event.id}>
          {index > 0 && <Hairline />}
          <EventRow {...{ card, now, speech, opens }} />
        </View>
      ))}
    </StageCard>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
  },
  words: { flex: 1, minWidth: 0, gap: 3 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spaceXs },
  track: {
    height: 5,
    marginTop: tokens.spaceXxs,
    borderRadius: 3,
    backgroundColor: BOARD.colorHairline,
    overflow: 'hidden',
  },
  done: { height: 5, borderRadius: 3 },
});
