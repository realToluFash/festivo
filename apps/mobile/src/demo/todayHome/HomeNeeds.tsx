import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  CardHeading,
  Chevron,
  Hairline,
  JewelDisc,
  StageCard,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { Pressable } from '../pressedRow.tsx';
import { Wording } from '../WholeLine.tsx';
import { CountBadge, EventMark, GroupLabel, StatePill, unheard } from './HomeParts.tsx';
import type { Opens } from './homePlaces.ts';
import { type Need, groupsOf } from './todayHomeRules.ts';
import type { Speech } from './todayHomeSpeech.ts';
import { needWords } from './todayHomeWords.ts';

function NeedRow({
  need,
  now,
  speech,
  opens,
}: {
  need: Need;
  now: Date;
  speech: Speech;
  opens: Opens;
}) {
  const big = useStacked();
  const mark = useMarkSize(28);
  const clock = useMarkSize(14);
  const { title, event, due, look, said } = needWords(need, now, speech);

  return (
    <Pressable
      ref={opens.from(`need.${need.key}`)}
      onPress={() => opens.need(need)}
      style={({ pressed }) => [styles.row, big && styles.fromTop, pressed && styles.pressed]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={said}
      testID={`demo.todayHome.need.${need.key}`}
    >
      <AtFirstLine on={big} words={16} mark={mark}>
        <EventMark event={need.event} side={28} round={9} />
      </AtFirstLine>
      <View style={styles.words}>
        <Wording size={16} weight="semibold">
          {title}
        </Wording>
        <View style={styles.under}>
          <Words
            size={14}
            line={1.35}
            weight="semibold"
            {...(!big && { numberOfLines: 1 })}
            style={styles.whole}
          >
            {event}
          </Words>
          {look === 'overdue' && (
            <View style={styles.late}>
              <Glyph name="clock" size={clock} ink={tokens.colorBrokenText} weight={2.4} />
              <Words
                size={14}
                line={1.35}
                weight="semibold"
                ink={tokens.colorBrokenText}
                figures
                style={styles.shrink}
              >
                {due}
              </Words>
            </View>
          )}
          {look === 'today' && <StatePill tone="strong">{due}</StatePill>}
          {look === 'plain' && (
            <Words size={14} line={1.35} ink={tokens.colorInkSecondary} figures>
              {due}
            </Words>
          )}
        </View>
      </View>
      {!big && <Chevron />}
    </Pressable>
  );
}

/** Everything that waits on the reader, by how soon: every row in sight. */
export function HomeNeeds({
  needs,
  now,
  speech,
  opens,
}: {
  needs: readonly Need[];
  now: Date;
  speech: Speech;
  opens: Opens;
}) {
  const { t, story } = speech;
  const title = t('todayScreen.needsYou');

  return (
    <StageCard testID="demo.todayHome.needs">
      <CardHeading
        glyph="inbox"
        title={title}
        said={needs.length === 0 ? undefined : t('todayScreen.needsHead', { count: needs.length })}
        end={needs.length > 0 && <CountBadge count={needs.length} jewel="violet" />}
      />
      {needs.length === 0 && (
        <View
          style={styles.nothing}
          accessible
          accessibilityLabel={t('todayScreen.nothingNeedsYou')}
        >
          <View {...unheard}>
            <JewelDisc jewel="emerald" glyph="tick" weight={3} />
          </View>
          <Words size={16} weight="semibold" style={styles.shrink}>
            {t('todayScreen.nothingNeedsYou')}
          </Words>
        </View>
      )}
      {groupsOf(needs).map(({ group, needs: held }, index) => (
        <View key={group} testID={`demo.todayHome.needs.${group}`}>
          <GroupLabel first={index === 0}>{story(group)}</GroupLabel>
          {held.map((need, at) => (
            <Fragment key={need.key}>
              {at > 0 && <Hairline />}
              <NeedRow {...{ need, now, speech, opens }} />
            </Fragment>
          ))}
        </View>
      ))}
    </StageCard>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: tokens.opacityPressed },
  shrink: { flexShrink: 1, minWidth: 0 },
  whole: { maxWidth: '100%' },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceMd,
  },
  fromTop: { alignItems: 'flex-start' },
  words: { flex: 1, minWidth: 0, gap: tokens.spaceHair },
  under: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spaceSm,
    rowGap: 1,
  },
  late: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  nothing: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceLg,
    paddingTop: tokens.spaceXxs,
    paddingBottom: tokens.spaceSm,
  },
});
