import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { MessageGlyph } from '../../components/MessageMarks.tsx';
import { ReadOut, readOut } from '../../components/ReadOut.tsx';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { useShell, useShellLayout } from '../../components/settingsShell.ts';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { AtFirstLine, Words, useMarkSize, useStacked } from '../overviewStages/StageMarks.tsx';
import { Card, LinkButton, WideButton } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { MessageWords } from './WriteWords.tsx';
import type { Act, Flow, Message } from './writeFlow.ts';
import { goesLines, headLine, laterTime, titleOr } from './writeLines.ts';
import { WRITER } from './writeSample.ts';
import { story } from './writeWords.ts';

const INK2 = tokens.colorInkSecondary;
const SECONDS = 10;
const HEARD_AT = 3;

/** One message to many: its ten seconds, the time it waits for, or who it has reached. */
export function MessagePage({
  message,
  flow,
  act,
  sends,
  onAsked,
  onElse,
}: {
  message: Message;
  flow: Flow;
  act: (one: Act) => void;
  sends: boolean;
  /** Cancel… has put its question at the page's end. */
  onAsked: () => void;
  onElse: (what: string) => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const { state, written } = message;
  const head = headLine(speech, message, flow.saved);

  return (
    <View testID={`demo.write.page.${state}`}>
      <Words
        size={28}
        line={1.2}
        weight="bold"
        tracking={-0.03}
        accessible
        accessibilityRole="header"
      >
        {titleOr(t, written.title)}
      </Words>
      <Words
        size={14}
        line={1.4}
        ink={INK2}
        figures
        accessible
        accessibilityLabel={head.said}
        style={styles.under}
      >
        {head.shown}
      </Words>
      <View
        style={[
          styles.bubble,
          !phone && !stacked && styles.bubblePad,
          state === 'sent' ? styles.bubbleSent : styles.bubbleWaits,
        ]}
      >
        <MessageWords wire={written.wire} />
      </View>
      {state === 'counting' && (
        <Countdown message={message} onCancel={() => act({ do: 'cancel', id: message.id })} />
      )}
      {state === 'scheduled' && (
        <Goes message={message} act={act} sends={sends} onAsked={onAsked} />
      )}
      {state === 'sent' && <Reached message={message} act={act} onElse={onElse} />}
    </View>
  );
}

function Countdown({ message, onCancel }: { message: Message; onCancel: () => void }) {
  const { t } = useSpeech();
  const stacked = useStacked();
  const { left } = message;
  const words = t('eventMessages.sendingIn', { count: left });
  const cancel = useRef<ViewInstance>(null);
  const [first] = useState(words);
  const side = useMarkSize(44);
  const round = 2 * Math.PI * 18;

  useEffect(() => {
    const wait = setTimeout(() => moveScreenReaderFocus(cancel.current), 600);
    readOut(first);

    return () => clearTimeout(wait);
  }, [first]);
  useEffect(() => {
    if (left === HEARD_AT) readOut(words);
  }, [left, words]);

  return (
    <Card style={[styles.counting, stacked && styles.countingStacked]}>
      <View
        style={{ width: side, height: side }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Svg width={side} height={side} viewBox="0 0 42 42">
          <Circle cx={21} cy={21} r={18} stroke="#E0DAFB" strokeWidth={3} fill="none" />
          <Circle
            cx={21}
            cy={21}
            r={18}
            stroke={tokens.colorAccent}
            strokeWidth={3}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${round} ${round}`}
            strokeDashoffset={round * (1 - left / SECONDS)}
            transform="rotate(-90 21 21)"
          />
        </Svg>
        <View style={styles.figure}>
          <Words size={16} line={1.2} weight="bold" figures maxFontSizeMultiplier={1.6}>
            {String(left)}
          </Words>
        </View>
      </View>
      <View style={!stacked && styles.grow}>
        <Words
          size={17}
          line={1.3}
          weight="bold"
          figures
          accessible
          accessibilityLabel={words}
          testID="demo.write.countdown"
        >
          {words}
        </Words>
        <Words size={13} line={1.4} ink={INK2} accessible>
          {story(t, 'nothingSent')}
        </Words>
      </View>
      <WideButton
        ref={cancel}
        label={t('eventMessages.cancel')}
        kind="tint"
        hugs
        onPress={onCancel}
        testID="demo.write.cancel"
      />
    </Card>
  );
}

function Goes({
  message,
  act,
  sends,
  onAsked,
}: {
  message: Message;
  act: (one: Act) => void;
  sends: boolean;
  onAsked: () => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const { tell } = useShell();
  const [asking, setAsking] = useState(false);
  const mark = useMarkSize(17);
  const { when, then } = goesLines(speech, message.goesAt ?? '', message.written.channels);

  return (
    <View>
      <View style={styles.goes}>
        <AtFirstLine on words={14} line={1.45} mark={mark}>
          <MessageGlyph name="clock" size={mark} ink={INK2} weight={2} />
        </AtFirstLine>
        <Words size={14} line={1.45} ink={INK2} figures accessible style={styles.grow}>
          <Words size={14} line={1.45} weight="bold" figures>
            {when}
          </Words>
          {` ${then}`}
        </Words>
      </View>
      {sends && !asking && (
        <View style={styles.acts}>
          <WideButton
            label={t('eventMessages.edit')}
            kind="tint"
            glyph="edit"
            hugs
            onPress={() => act({ do: 'change', id: message.id })}
            testID="demo.write.scheduled.edit"
          />
          <WideButton
            label={t('eventMessages.sendNow')}
            kind="tint"
            hugs
            onPress={() => act({ do: 'sendNow', id: message.id })}
            testID="demo.write.scheduled.now"
          />
          <LinkButton
            label={t('eventMessages.cancelEllipsis')}
            size={15}
            onPress={() => {
              setAsking(true);
              setTimeout(onAsked, 80);
            }}
            style={styles.atEnd}
            testID="demo.write.scheduled.cancel"
          />
        </View>
      )}
      {asking && (
        <Card style={styles.ask}>
          <ReadOut
            words={t('eventMessages.cancelSubject', { subject: titleOr(t, message.written.title) })}
          >
            <Words size={17} line={1.3} weight="bold" accessible accessibilityRole="header">
              {t('eventMessages.cancelSubject', { subject: titleOr(t, message.written.title) })}
            </Words>
          </ReadOut>
          <Words size={15} line={1.4} ink={INK2} accessible>
            {t('eventMessages.cancelLine')}
          </Words>
          <View style={styles.askActs}>
            <WideButton
              label={t('eventMessages.keepIt')}
              kind="tint"
              hugs
              onPress={() => setAsking(false)}
              testID="demo.write.scheduled.keep"
            />
            <WideButton
              label={t('eventMessages.cancelMessage')}
              kind="tint"
              hugs
              onPress={() => {
                act({ do: 'drop', id: message.id });
                tell(t('eventMessages.cancelledSaid'));
              }}
              testID="demo.write.scheduled.drop"
            />
          </View>
        </Card>
      )}
    </View>
  );
}

function Reached({
  message,
  act,
  onElse,
}: {
  message: Message;
  act: (one: Act) => void;
  onElse: (what: string) => void;
}) {
  const speech = useSpeech();
  const { t } = speech;
  const mark = useMarkSize(16);
  const { reached, people, waits, sentAt } = message;
  const where = [
    t('eventMessages.onTheirPage'),
    WRITER,
    sentAt == null ? '' : laterTime(speech, sentAt),
  ];
  const sms = waits.filter((one) => one.channel === 'sms').length;
  const whatsApp = waits.length - sms;
  const held = [
    whatsApp > 0 ? t('eventMessages.held.whatsAppAlone', { count: whatsApp }) : null,
    sms > 0 ? t('eventMessages.held.smsAlone', { count: sms }) : null,
  ].filter((part) => part != null);
  const who = t('eventMessages.whoItReached');
  const stacked = useStacked();
  const wide = useShellLayout() !== 'phone' && !stacked;

  return (
    <View>
      <View style={styles.receipt}>
        <View style={styles.where}>
          <MessageGlyph name="page" size={mark} ink={INK2} weight={2} />
          <Words
            size={13}
            line={1.4}
            ink={INK2}
            figures
            accessible
            accessibilityLabel={where.join('. ')}
            style={styles.shrink}
          >
            {where.join(' · ')}
          </Words>
        </View>
        <View style={styles.bar}>
          <View
            style={[styles.barDone, { width: `${people === 0 ? 0 : (reached / people) * 100}%` }]}
          />
        </View>
        <Words size={15} line={1.35} weight="bold" figures accessible testID="demo.write.reached">
          {t('eventMessages.reached', { count: reached, total: people })}
        </Words>
        <LinkButton
          label={who}
          size={15.5}
          chevron
          onPress={() => onElse(who)}
          style={styles.who}
          testID="demo.write.whoReached"
        />
      </View>
      {held.length > 0 && (
        <View style={[styles.held, wide && styles.heldWide]}>
          <HeldNotice words={held.join(' ')} fills={wide} />
          <LinkButton
            label={t('eventMessages.held.waitingForCredits')}
            size={16}
            chevron
            onPress={() => act({ do: 'waiting' })}
            style={wide && styles.middle}
            testID="demo.write.toWaiting"
          />
        </View>
      )}
    </View>
  );
}

/** The kit's heed notice with the clock of what waits, not the mark of what may go wrong. */
function HeldNotice({ words, fills }: { words: string; fills: boolean }) {
  return (
    <ReadOut
      words={words}
      style={[styles.notice, fills && styles.grow, jewelled('topaz', 24, 0.22)]}
    >
      <View style={styles.noticeMark}>
        <KitMark name="clock" size={20} ink={tokens.colorInkOnDark} weight={2.4} />
      </View>
      <Words
        size={15}
        line={1.4}
        weight="semibold"
        ink={tokens.colorInkOnDark}
        figures
        accessible
        style={styles.grow}
      >
        {words}
      </Words>
    </ReadOut>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  under: { marginTop: 8 },
  bubble: {
    alignSelf: 'flex-end',
    maxWidth: '92%',
    marginTop: 16,
    paddingVertical: 14,
    paddingHorizontal: 15,
    borderRadius: 18,
    borderBottomRightRadius: 5,
  },
  bubblePad: { maxWidth: '84%' },
  bubbleSent: { backgroundColor: tokens.colorAccentTint },
  bubbleWaits: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#D0D0DA',
    backgroundColor: tokens.colorCard,
  },
  counting: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 12,
  },
  countingStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  figure: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  goes: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 14 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 14 },
  atEnd: { marginLeft: 'auto' },
  ask: { gap: 8, marginTop: 14, padding: 16 },
  askActs: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  receipt: { alignItems: 'flex-end', marginTop: 12 },
  where: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  bar: {
    width: 200,
    maxWidth: '100%',
    height: 8,
    marginTop: 13,
    marginBottom: 6,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#EAEAF0',
  },
  barDone: { height: 8, borderRadius: 4, backgroundColor: tokens.colorAccent },
  who: { alignSelf: 'flex-end' },
  held: { gap: 6, marginTop: 14 },
  middle: { alignSelf: 'center' },
  heldWide: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  notice: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 18,
  },
  noticeMark: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
});
