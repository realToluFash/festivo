import { StyleSheet, View } from 'react-native';

import { MessageGlyph } from '../../components/MessageMarks.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Avatar } from '../guestList/GuestListParts.tsx';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { AtFirstLine, Words, useMarkSize } from '../overviewStages/StageMarks.tsx';
import { JEWELS } from '../overviewStages/overviewStagesTokens.ts';
import { Disc, waitingLine } from './WriteList.tsx';
import { Between, Card, HelpLine } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { BackPill } from './WriteStream.tsx';
import { type Flow, heldNotices } from './writeFlow.ts';
import { channelWord, titleOr } from './writeLines.ts';

const [HELD] = JEWELS.topaz;

/** Every notice held for credits, in the order it was held. */
export function WaitingPage({
  flow,
  backName,
  onBack,
}: {
  flow: Flow;
  /** To the message it was opened from, where the bar has no way back to it. */
  backName: string | null;
  onBack: () => void;
}) {
  const { t } = useSpeech();
  const clock = useMarkSize(15);
  const waiting = heldNotices(flow);

  return (
    <View testID="demo.write.queue">
      {backName != null && (
        <View style={styles.back}>
          <BackPill name={backName} onPress={onBack} testID="demo.write.queue.back" />
        </View>
      )}
      <View style={styles.head}>
        <Disc glyph="coin" size={44} />
        <View style={styles.grow}>
          <Words
            size={28}
            line={1.15}
            weight="bold"
            tracking={-0.03}
            accessible
            accessibilityRole="header"
          >
            {t('eventMessages.held.waitingForCredits')}
          </Words>
          <Words size={15} line={1.35} weight="semibold" figures accessible>
            {waitingLine(t, waiting)}
          </Words>
        </View>
      </View>
      <View style={styles.helps}>
        <HelpLine glyph="clock" words={t('eventMessages.held.inOrder')} />
        <HelpLine glyph="info" words={t('eventMessages.creditsNotInApp')} />
      </View>
      <Card style={styles.list}>
        {waiting.map((notice, index) => {
          const channel = channelWord(t, notice.channel);
          const title = titleOr(t, notice.message.written.title);

          return (
            <HeardAsOne
              key={`${notice.message.id}.${notice.person.id}.${notice.channel}`}
              said={`${notice.person.name}. ${channel}. ${title}`}
              testID={`demo.write.queue.${notice.person.id}`}
            >
              {index > 0 && <Between inset={68} />}
              <View style={styles.row}>
                <Avatar name={notice.person.name} size={40} />
                <View style={styles.grow}>
                  <Words size={17} line={1.3} weight="semibold">
                    {notice.person.name}
                  </Words>
                  <View style={styles.line}>
                    <AtFirstLine on words={14} line={1.35} mark={clock}>
                      <MessageGlyph name="clock" size={clock} ink={HELD} weight={2.4} />
                    </AtFirstLine>
                    <Words size={14} line={1.35} ink={tokens.colorInkSecondary} style={styles.grow}>
                      <Words size={14} line={1.35} weight="semibold">
                        {channel}
                      </Words>
                      {` · ${title}`}
                    </Words>
                  </View>
                </View>
              </View>
            </HeardAsOne>
          );
        })}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  list: { maxWidth: 480 },
  back: { flexDirection: 'row', marginBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  helps: { gap: 4, marginTop: 12, marginBottom: 14, paddingHorizontal: 8 },
  row: {
    minHeight: 61,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
    paddingHorizontal: 16,
  },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
});
