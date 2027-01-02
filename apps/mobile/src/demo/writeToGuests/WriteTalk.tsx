import { type ReactNode, type Ref, useRef } from 'react';
import { Pressable, StyleSheet, type TextInputInstance, View } from 'react-native';

import { TextField } from '../../components/Field.tsx';
import { HeardAsOne } from '../../components/HeardAsOne.tsx';
import { putKeysAway } from '../../components/keyboardWatch.ts';
import { useShellLayout } from '../../components/settingsShell.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { tokens } from '../../theme/tokens.ts';
import { KitMark, LOOK, jewelled } from '../coverEditor/CoverEditorKit.tsx';
import { Avatar } from '../guestList/GuestListParts.tsx';
import {
  AtFirstLine,
  Dots,
  PillWords,
  Words,
  useMarkSize,
  useStacked,
  useTextScale,
} from '../overviewStages/StageMarks.tsx';
import { jewelFill } from '../overviewStages/overviewStagesTokens.ts';
import { EventLine } from './WriteEvent.tsx';
import { HelpLine, MessageMark } from './WriteParts.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { DayRule, Meta, type Stand, StreamPage } from './WriteStream.tsx';
import { type Entry, type Talk, byDay, dayOfDone } from './talks.ts';
import type { Act } from './writeFlow.ts';
import { channelWord, laterTime } from './writeLines.ts';
import { type Channel, isBlank } from './writeRules.ts';
import { type Say, type Speech } from './writeWords.ts';

const INK2 = tokens.colorInkSecondary;

export function talkName(t: Say, { name, matched }: Talk): string {
  return name ?? t(matched ? 'eventMessages.guestNoName' : 'eventMessages.unknownSender');
}

const ANSWERED_BY: Readonly<Record<Channel, string>> = {
  email: 'eventMessages.answerChannelEmail',
  sms: 'eventMessages.answerChannelSms',
  whatsapp: 'eventMessages.answerChannelWhatsApp',
};

function answerLine(t: Say, { name, by }: Talk): string {
  const channel = t(ANSWERED_BY[by]);

  return name == null
    ? t('eventMessages.answerLineNoName', { channel })
    : t('eventMessages.answerLine', { name, channel });
}

/** One guest’s conversation. */
export function TalkPage({
  talk,
  draft,
  act,
  sends,
  typing,
  bar,
  titleRef,
  onMore,
}: {
  talk: Talk;
  draft: string;
  act: (one: Act) => void;
  sends: boolean;
  /** Its field has the caret as it opens. */
  typing: boolean;
  bar: ReactNode;
  titleRef: Ref<TextHandle>;
  onMore: () => void;
}) {
  const speech = useSpeech();
  const { t, event } = speech;
  const phone = useShellLayout() === 'phone';
  const line = answerLine(t, talk);
  const days = byDay(talk.entries, event.zone, ({ at }) => at);
  const { done } = talk;
  const marked = done == null ? null : dayOfDone(days, done.at, event.zone);
  const answers = sends && talk.matched;

  return (
    <StreamPage
      bar={bar}
      ends={talk.entries.length}
      testID={`demo.write.talk.${talk.id}`}
      renderHead={(stand) => (
        <Head
          talk={talk}
          stand={stand}
          acts={answers}
          titleRef={titleRef}
          onSettle={() => act({ do: 'settle', id: talk.id, done: talk.waiting, at: event.now })}
          onMore={onMore}
        />
      )}
      renderEntries={({ keysUp, squeezed }) => (
        <>
          {days.map(({ day, entries }, at) => (
            <View key={day} style={styles.entries}>
              <DayRule at={entries[0]?.at ?? ''} />
              {entries.map((entry) => (
                <One key={entry.at} entry={entry} wide={!phone && !squeezed} />
              ))}
              {done != null && marked === at && (
                <DoneLine
                  words={t('eventMessages.doneBy', {
                    name: done.by,
                    time: laterTime(speech, done.at),
                  })}
                />
              )}
            </View>
          ))}
          {answers && phone && keysUp && <HelpLine glyph="page" glyphSize={15} words={line} />}
        </>
      )}
      renderFoot={(stand) =>
        answers ? (
          <Answer
            talk={talk}
            draft={draft}
            line={line}
            stand={stand}
            typing={typing}
            act={act}
            now={event.now}
          />
        ) : (
          <View style={{ paddingHorizontal: stand.side + 4, paddingTop: 10 }}>
            <HelpLine
              glyph="info"
              size={14}
              glyphSize={18}
              words={t(sends ? 'eventMessages.matchToAnswer' : 'eventMessages.onlySend')}
            />
          </View>
        )
      }
    />
  );
}

function Head({
  talk,
  stand: { side, squeezed },
  acts,
  titleRef,
  onSettle,
  onMore,
}: {
  talk: Talk;
  stand: Stand;
  acts: boolean;
  titleRef: Ref<TextHandle>;
  onSettle: () => void;
  onMore: () => void;
}) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const name = talkName(t, talk);
  const title = (
    <Words
      ref={titleRef}
      size={phone ? 26 : 20}
      line={phone ? 1.2 : 1.25}
      weight="bold"
      tracking={-0.02}
      accessible
      accessibilityRole="header"
      style={styles.grow}
    >
      {name}
    </Words>
  );
  const address = (
    <Words
      size={14}
      line={1.3}
      ink={INK2}
      figures
      accessible
      accessibilityLabel={talk.address}
      style={styles.address}
    >
      {stacked || squeezed || phone ? breaksAtMarks(talk.address) : talk.address}
    </Words>
  );
  const settle = acts && <Settle done={talk.waiting} onPress={onSettle} />;
  const more = acts && (
    <Pressable
      onPress={onMore}
      style={({ pressed }) => [styles.more, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('eventMessages.moreActions', { name })}
      testID="demo.write.talk.more"
    >
      <Dots />
    </Pressable>
  );
  if (stacked || squeezed)
    return (
      <View style={[styles.head, { paddingHorizontal: side, paddingTop: phone ? 0 : 16 }]}>
        {phone && <EventLine />}
        {!phone && (
          <View style={styles.headRow}>
            <Face talk={talk} name={name} />
            {more}
          </View>
        )}
        <View style={styles.headRow}>
          {title}
          {phone && more}
        </View>
        {address}
        {settle}
      </View>
    );
  if (phone)
    return (
      <View style={[styles.head, { paddingHorizontal: side }]}>
        <EventLine style={styles.event} />
        {title}
        <View style={styles.under}>
          {address}
          {acts && (
            <View style={styles.acts}>
              {settle}
              {more}
            </View>
          )}
        </View>
      </View>
    );

  return (
    <View style={{ paddingHorizontal: side }}>
      <View style={styles.headPad}>
        <Face talk={talk} name={name} />
        <View style={styles.grow}>
          {title}
          {address}
        </View>
        {settle}
        {more}
      </View>
    </View>
  );
}

/** An address too long for its line goes to the next at its @ or its last dot, before a letter of it is parted. */
export function breaksAtMarks(address: string): string {
  return address.replace('@', '\u200b@').replace(/\.(?=[^.]*$)/u, '\u200b.');
}

function Face({ talk, name }: { talk: Talk; name: string }) {
  if (talk.name != null) return <Avatar name={name} size={44} />;

  return (
    <View style={styles.face}>
      <Words size={16} line={1} weight="bold" ink={tokens.colorInkOnDark} maxFontSizeMultiplier={1}>
        {talk.matched ? '?' : '??'}
      </Words>
    </View>
  );
}

export function Settle({ done, onPress }: { done: boolean; onPress: () => void }) {
  const { t } = useSpeech();
  const mark = useMarkSize(18);
  const words = t(done ? 'eventMessages.markAsDone' : 'eventMessages.markAsWaiting');

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.settle, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={words}
      testID="demo.write.settle"
    >
      {done && (
        <AtFirstLine on words={15} line={1.25} mark={mark}>
          <KitMark name="tick" size={mark} ink={tokens.colorAccent} weight={2.2} />
        </AtFirstLine>
      )}
      <PillWords
        size={15}
        line={1.25}
        weight="semibold"
        ink={tokens.colorAccent}
        style={styles.shrink}
      >
        {words}
      </PillWords>
    </Pressable>
  );
}

function One({ entry, wide }: { entry: Entry; wide: boolean }) {
  const speech = useSpeech();
  const { t } = speech;
  const stacked = useStacked();
  const most = !stacked && { maxWidth: wide ? 440 : 303 };
  const time = laterTime(speech, entry.at);
  if (entry.kind === 'guest')
    return (
      <View style={styles.theirs}>
        <View style={[styles.bubble, styles.bubbleTheirs, most]}>
          <Words size={16} line={1.5} accessible>
            {entry.words}
          </Words>
        </View>
        <Meta mark={entry.by} words={`${channelWord(t, entry.by)} · ${time}`} end={false} />
      </View>
    );
  const told = toldOf(speech, entry);
  if (entry.kind === 'invitation')
    return (
      <HeardAsOne
        said={`${t('eventMessages.invite.title')}. ${entry.who}. ${time}. ${told.words.replace(' · ', '. ')}. ${told.seen}`}
        testID="demo.write.talk.invitation"
      >
        <View style={[styles.invitation, stacked ? null : styles.invitationWide]}>
          <View style={styles.inviteTitle}>
            {!stacked && <KitMark name="mail" size={16} ink={INK2} weight={2} />}
            <Words size={15} line={1.3} weight="semibold">
              {t('eventMessages.invite.title')}
            </Words>
          </View>
          <Meta mark={null} words={`${entry.who} · ${time}`} end={false} />
          <Meta mark={told.mark} words={told.words} end={false} />
          <Meta mark={null} words={told.seen} end={false} />
        </View>
      </HeardAsOne>
    );

  return (
    <View style={styles.ours}>
      <View style={[styles.bubble, styles.bubbleOurs, most]}>
        <Words size={16} line={1.5} accessible>
          {entry.words}
        </Words>
      </View>
      <Meta mark="page" words={`${t('eventMessages.onGuestPage')} · ${entry.who} · ${time}`} end />
      <Meta mark={told.mark} words={told.words} end />
      <Meta mark={null} words={told.seen} end />
    </View>
  );
}

function toldOf(speech: Speech, entry: Exclude<Entry, { kind: 'guest' }>) {
  const { t } = speech;
  const until = entry.kind === 'answer' ? entry.waitsUntil : undefined;
  const going = entry.kind === 'answer' && entry.onItsWay === true;
  const state =
    until != null
      ? t('eventMessages.waitingUntil', { time: until })
      : t(going ? 'eventMessages.sending' : 'eventMessages.stateDelivered');

  return {
    mark: until != null || going ? ('waits' as const) : ('delivered' as const),
    words: `${channelWord(t, entry.by)} · ${state}`,
    seen:
      entry.seen == null
        ? t('eventMessages.pageNotSeen')
        : t('eventMessages.pageSeenAt', { time: laterTime(speech, entry.seen) }),
  };
}

function DoneLine({ words }: { words: string }) {
  const mark = useMarkSize(16);

  return (
    <View style={styles.doneLine}>
      <AtFirstLine on words={14} line={1.4} mark={mark}>
        <KitMark name="tick" size={mark} ink={INK2} weight={2.2} />
      </AtFirstLine>
      <Words size={14} line={1.4} ink={INK2} figures accessible style={styles.grow}>
        {words}
      </Words>
    </View>
  );
}

function Answer({
  talk,
  draft,
  line,
  stand: { side, squeezed, keysUp },
  typing,
  act,
  now,
}: {
  talk: Talk;
  draft: string;
  line: string;
  stand: Stand;
  typing: boolean;
  act: (one: Act) => void;
  now: string;
}) {
  const { t } = useSpeech();
  const phone = useShellLayout() === 'phone';
  const stacked = useStacked();
  const field = useRef<TextInputInstance>(null);
  const size = 16 * useTextScale();
  const ready = !isBlank(draft);
  const under = stacked || squeezed;
  const typed = phone && keysUp && !stacked;
  const words = t('eventMessages.send');

  return (
    <View
      style={[styles.answer, { paddingHorizontal: side }, typed && styles.answerTyped]}
      testID="demo.write.answer"
    >
      {!typed && (!phone || !keysUp || stacked) && (
        <View style={styles.answerLine}>
          {!stacked && <MessageMark name="page" size={15} />}
          <Words size={13} line={1.45} ink={INK2} accessible style={styles.grow}>
            {line}
          </Words>
        </View>
      )}
      <View style={[styles.answerRow, under && styles.answerUnder]}>
        <AnswerField
          fieldRef={field}
          size={size}
          value={draft}
          typing={typing}
          prompt={t('eventMessages.writeAnswer')}
          name={t('eventMessages.yourAnswer')}
          onChange={(text) => act({ do: 'reply', id: talk.id, words: text })}
          wide={under}
          testID="demo.write.answer.field"
        />
        <SendButton
          label={words}
          off={!ready}
          onPress={() => {
            putKeysAway();
            act({ do: 'answer', id: talk.id, at: now });
          }}
          testID="demo.write.answer.send"
        />
      </View>
    </View>
  );
}

export function AnswerField({
  fieldRef,
  size,
  value,
  typing,
  prompt,
  name,
  onChange,
  wide,
  testID,
}: {
  fieldRef: Ref<TextInputInstance>;
  size: number;
  value: string;
  typing: boolean;
  prompt: string;
  name: string;
  onChange: (text: string) => void;
  wide: boolean;
  testID: string;
}) {
  return (
    <TextField
      ref={fieldRef}
      multiline
      scrollEnabled={false}
      allowFontScaling={false}
      autoFocus={typing}
      value={value}
      onChangeText={onChange}
      placeholder={prompt}
      placeholderTextColor={tokens.colorInkSecondary}
      autoCapitalize="sentences"
      accessibilityLabel={name}
      style={[
        styles.field,
        wide ? styles.fieldWide : styles.grow,
        { fontSize: size, lineHeight: size * 1.44 },
      ]}
      testID={testID}
    />
  );
}

export function SendButton({
  label,
  off,
  onPress,
  testID,
}: {
  label: string;
  off: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.send,
        off ? styles.sendOff : jewelled('violet', 14),
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      testID={testID}
    >
      <PillWords size={15} line={1.25} weight="semibold" ink={off ? INK2 : tokens.colorInkOnDark}>
        {label}
      </PillWords>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: tokens.opacityPressed },
  head: { paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: LOOK.hair },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headPad: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: LOOK.hair,
  },
  event: { paddingBottom: 2 },
  under: {
    minHeight: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
  },
  address: { flexGrow: 1000, flexShrink: 1, minWidth: 0 },
  acts: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  more: {
    width: 44,
    height: 44,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
  },
  face: {
    width: 44,
    height: 44,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    ...jewelFill('violet'),
  },
  settle: {
    minHeight: 44,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  entries: { gap: 12 },
  theirs: { alignItems: 'flex-start', gap: 6 },
  ours: { alignItems: 'flex-end', gap: 4 },
  bubble: { maxWidth: '100%', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18 },
  bubbleTheirs: {
    borderWidth: 1,
    borderColor: LOOK.hair,
    borderBottomLeftRadius: 6,
    backgroundColor: tokens.colorCard,
  },
  bubbleOurs: { borderBottomRightRadius: 6, backgroundColor: tokens.colorAccentTint },
  invitation: {
    alignSelf: 'flex-end',
    maxWidth: '100%',
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: tokens.colorCard,
    boxShadow: LOOK.raised,
  },
  invitationWide: { width: 303 },
  inviteTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  doneLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  answer: { gap: 8, paddingTop: 10 },
  answerTyped: { paddingVertical: 10, backgroundColor: tokens.colorCard },
  answerLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  answerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  answerUnder: { flexDirection: 'column', alignItems: 'flex-end' },
  field: {
    minHeight: 44,
    paddingTop: 9,
    paddingBottom: 9,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: tokens.colorCard,
    textAlignVertical: 'top',
  },
  fieldWide: { alignSelf: 'stretch' },
  send: {
    minHeight: 44,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 22,
  },
  sendOff: { backgroundColor: LOOK.hair },
});
