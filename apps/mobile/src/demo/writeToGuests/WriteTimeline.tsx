import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { MessageGlyph } from '../../components/MessageMarks.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  AtFirstLine,
  Mark,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { OnMark } from './WriteList.tsx';
import { Card, HelpLine, LinkButton } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { laterDate } from './writeLines.ts';
import { AUTOMATIC, MOMENTS, type Moment, NEXT_TO } from './writeTimeline.ts';

const INK2 = tokens.colorInkSecondary;
const RAIL = 20;

/** Automatic messages beside the list on an iPad, as sc-190521 has it; its switches turn here and send nothing. */
export function Timeline({ sends, onElse }: { sends: boolean; onElse: (what: string) => void }) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const mark = useMarkSize(16);

  return (
    <View testID="demo.write.timeline">
      <Words
        size={26}
        line={1.2}
        weight="bold"
        tracking={-0.03}
        accessible
        accessibilityRole="header"
      >
        {t('eventMessages.automatic.heading')}
      </Words>
      <View style={[styles.under, stacked && styles.underStacked]}>
        <Words size={15} line={1.4} ink={INK2} figures accessible style={styles.shrink}>
          {t('eventMessages.automatic.time', { time: '10:00' })}
        </Words>
        <View style={styles.rules}>
          <Mark name="info" size={mark} ink={tokens.colorAccent} weight={2.2} />
          <LinkButton
            label={AUTOMATIC.rules}
            onPress={() => onElse(AUTOMATIC.rules)}
            testID="demo.write.rules"
          />
        </View>
      </View>
      {!sends && (
        <View style={styles.locked}>
          <HelpLine glyph="lock" size={14} words={t('eventMessages.automatic.noSwitch')} />
        </View>
      )}
      <View style={styles.moments}>
        {MOMENTS.map((moment, at) => (
          <MomentAt
            key={moment.day}
            moment={moment}
            last={at === MOMENTS.length - 1}
            sends={sends}
            onElse={onElse}
          />
        ))}
      </View>
    </View>
  );
}

function MomentAt({
  moment,
  last,
  sends,
  onElse,
}: {
  moment: Moment;
  last: boolean;
  sends: boolean;
  onElse: (what: string) => void;
}) {
  return (
    <View style={styles.moment}>
      <View style={styles.rail}>
        {!last && <View style={styles.line} />}
        <AtFirstLine on words={15} line={1.4} mark={14}>
          <View
            style={[
              styles.dot,
              moment.mark === 'next' && styles.dotNext,
              moment.mark === 'event' && styles.dotEvent,
            ]}
          />
        </AtFirstLine>
      </View>
      <View style={[styles.grow, !last && styles.momentFoot]}>
        <Words size={15} line={1.4} ink={INK2} figures accessible>
          <Words size={15} line={1.4} weight="bold">
            {moment.day}
          </Words>
          {` · ${moment.what}`}
        </Words>
        {moment.under != null && (
          <Words size={13.5} line={1.45} ink={INK2} figures accessible>
            {moment.under}
          </Words>
        )}
        {moment.opens != null && (
          <AutomaticMessage which={moment.opens} sends={sends} onElse={onElse} />
        )}
      </View>
    </View>
  );
}

function AutomaticMessage({
  which,
  sends,
  onElse,
}: {
  which: 'reminders' | 'before';
  sends: boolean;
  onElse: (what: string) => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const [on, setOn] = useState(true);
  const stacked = useStacked();
  const clock = useMarkSize(15);
  const name = t(`eventMessages.automatic.${which}`);
  const reminders = which === 'reminders';
  const next = NEXT_TO[which];
  const lines = [
    {
      words: reminders ? AUTOMATIC.remindersLine : AUTOMATIC.beforeLine,
      act: t('eventMessages.preview'),
      id: 'preview',
    },
    {
      words: reminders ? AUTOMATIC.remindersBy : AUTOMATIC.beforeBy,
      act: AUTOMATIC.channels,
      id: 'channels',
    },
  ];

  return (
    <Card style={styles.message}>
      <View style={styles.messageHead}>
        <Words
          size={16}
          line={1.3}
          weight="bold"
          accessible
          accessibilityRole="header"
          style={styles.grow}
        >
          {name}
        </Words>
        {sends ? (
          <Switch
            value={on}
            onValueChange={setOn}
            trackColor={{ true: tokens.colorAccent, false: tokens.colorInsetBorder }}
            accessibilityLabel={name}
            testID={`demo.write.automatic.${which}`}
          />
        ) : (
          <OnMark word={t('eventMessages.automatic.on')} />
        )}
      </View>
      {lines.map((line) => (
        <View key={line.id} style={[styles.messageLine, stacked && styles.messageLineStacked]}>
          <Words size={15} line={1.4} ink={INK2} accessible style={!stacked && styles.grow}>
            {line.words}
          </Words>
          <LinkButton
            label={line.act}
            spoken={`${line.act}. ${name}`}
            chevron
            onPress={() => onElse(line.act)}
            style={styles.act}
            testID={`demo.write.automatic.${which}.${line.id}`}
          />
        </View>
      ))}
      <View style={styles.next}>
        <AtFirstLine on words={13.5} line={1.4} mark={clock}>
          <MessageGlyph name="clock" size={clock} ink={INK2} weight={2} />
        </AtFirstLine>
        <Words size={13.5} line={1.4} ink={INK2} figures accessible style={styles.grow}>
          {t('eventMessages.automatic.next', {
            count: next.count,
            date: laterDate(speech, next.at),
          })}
        </Words>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  under: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 6,
  },
  underStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 0 },
  rules: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  locked: { marginBottom: 6 },
  moments: { marginTop: 10 },
  moment: { flexDirection: 'row', gap: 12 },
  rail: { width: RAIL, alignItems: 'center' },
  line: {
    position: 'absolute',
    top: 16,
    bottom: -8,
    width: 2,
    backgroundColor: BOARD.colorLine,
  },
  dot: {
    width: 14,
    height: 14,
    borderWidth: 2,
    borderColor: BOARD.colorLine,
    borderRadius: 7,
    backgroundColor: tokens.colorCard,
  },
  dotNext: { borderColor: tokens.colorAccent, backgroundColor: tokens.colorAccent },
  dotEvent: {
    width: 11,
    height: 11,
    borderWidth: 0,
    borderRadius: 2,
    backgroundColor: '#454B6B',
    transform: [{ rotate: '45deg' }],
  },
  momentFoot: { paddingBottom: 14 },
  message: { marginTop: 8, paddingTop: 12, paddingBottom: 14, paddingHorizontal: 16 },
  messageHead: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 12 },
  messageLine: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 12 },
  messageLineStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 0 },
  act: { minHeight: 30 },
  next: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 4 },
});
