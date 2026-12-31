import { useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MessageGlyph } from '../../components/MessageMarks.tsx';
import { tokens } from '../../theme/tokens.ts';
import { LOOK } from '../coverEditor/CoverEditorKit.tsx';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { useArrival, useRise } from '../layerHooks.ts';
import {
  AtFirstLine,
  Hairline,
  Words,
  useMarkSize,
  useStacked,
} from '../overviewStages/StageMarks.tsx';
import { BOARD } from '../overviewStages/overviewStagesTokens.ts';
import { EventLine } from '../writeToGuests/WriteEvent.tsx';
import { LayerBody, useWholeWindow } from '../writeToGuests/WriteLayer.tsx';
import { WideButton } from '../writeToGuests/WriteParts.tsx';
import type { Act } from './automaticFlow.ts';
import {
  dayWords,
  guestsWords,
  questionTitle,
  savedWords,
  staysWords,
  timingWords,
} from './automaticLines.ts';
import { INK2, MoreFade, Prose, useDayHeld } from './AutomaticParts.tsx';
import type { Cancelled, OffQuestion } from './automaticRules.ts';
import { useWords } from './AutomaticSpeech.tsx';
import { story } from './automaticWords.ts';

const WIDTH = 345;
const EDGE = 16;

/** What turning a message off would cancel, asked before it is done. It is one column that scrolls whole, its two answers after the list. */
export function OffDialog({ question, act }: { question: OffQuestion; act: (one: Act) => void }) {
  const speech = useWords();
  const { t } = speech;
  const dayHeld = useDayHeld();
  const stacked = useStacked();
  const { width, height } = useWholeWindow();
  const { top, bottom } = useSafeAreaInsets();
  const title = useArrival(false);
  const rise = useRise(tokens.motionRise);
  const mark = useMarkSize(14);
  const [more, setMore] = useState(false);
  const { message, sends, stays, saved } = question;
  const keep = () => act({ do: 'answer', off: false });

  return (
    <View style={styles.scrim} testID="demo.automatic.off">
      <Animated.View
        style={[
          styles.box,
          {
            width: Math.min(WIDTH, width - 2 * EDGE),
            maxHeight: height - top - bottom - 2 * EDGE,
            transform: [{ translateY: rise }],
          },
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={keep}
        role="alertdialog"
      >
        <LayerBody hugs foot={16} onMore={setMore} testID="demo.automatic.off.body">
          <View style={styles.inside}>
            <EventLine />
            <Words
              ref={title}
              size={20}
              line={1.25}
              weight="bold"
              tracking={-0.01}
              accessible
              accessibilityRole="header"
            >
              {questionTitle(t, message)}
            </Words>
            <Prose soft>{story(t, 'offLead')}</Prose>
            <View style={styles.list}>
              {sends.map((send, at) => (
                <View key={send.day}>
                  {at > 0 && <Hairline />}
                  <CancelledRow send={send} reasons={message === 'reminders'} />
                </View>
              ))}
            </View>
            {stays != null && <Prose>{staysWords(t, stays)}</Prose>}
            {saved.map((ask) => (
              <View key={ask.day} style={styles.saved}>
                <AtFirstLine on words={13} line={1.45} mark={mark}>
                  <MessageGlyph name="clock" size={mark} ink={INK2} weight={2.2} />
                </AtFirstLine>
                <Words size={13} line={1.45} ink={INK2} figures accessible style={styles.grow}>
                  {dayHeld(savedWords(speech, ask), ask.day)}
                </Words>
              </View>
            ))}
            <View style={[styles.answers, stacked && styles.answersStacked]}>
              <WideButton
                label={story(t, 'keepOn')}
                kind="tint"
                shares={!stacked}
                onPress={keep}
                testID="demo.automatic.off.keep"
              />
              <WideButton
                label={t('eventMessages.automatic.turnOff')}
                kind="main"
                shares={!stacked}
                onPress={() => act({ do: 'answer', off: true })}
                testID="demo.automatic.off.confirm"
              />
            </View>
          </View>
        </LayerBody>
        <MoreFade on="card" shown={more} />
      </Animated.View>
    </View>
  );
}

function CancelledRow({ send, reasons }: { send: Cancelled; reasons: boolean }) {
  const speech = useWords();
  const { t } = speech;
  const date = dayWords(speech, send.day);
  const to = guestsWords(t, send.count);
  const lines = reasons
    ? send.timings.flatMap((timing) => {
        const { line, under } = timingWords(speech, timing);

        return under == null ? [line] : [line, under];
      })
    : [];

  return (
    <HeardAsOne said={[`${date}, ${to}`, ...lines].join('. ')} style={styles.row}>
      <View style={styles.rowHead}>
        <Words size={15} weight="semibold" figures>
          {date}
        </Words>
        <Words size={15} ink={INK2} figures>
          {to}
        </Words>
      </View>
      {lines.map((line) => (
        <Words key={line} size={13} line={1.4} ink={INK2} figures>
          {line}
        </Words>
      ))}
    </HeardAsOne>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  scrim: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.scrimDialog,
  },
  box: {
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.layer,
  },
  inside: { gap: 10, paddingTop: 20, paddingHorizontal: 20 },
  list: {
    paddingVertical: 2,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: BOARD.colorHairline,
  },
  row: { gap: 1, paddingVertical: 9 },
  rowHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  saved: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  answers: { flexDirection: 'row', gap: 10, paddingTop: 6 },
  answersStacked: { flexDirection: 'column' },
});
