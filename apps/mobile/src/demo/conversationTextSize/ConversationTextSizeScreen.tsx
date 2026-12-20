import { answerChannelWord } from '@soirely/domain';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import {
  Dimensions,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextField } from '../../components/Field.tsx';
import { MessageGlyph, WhereMark } from '../../components/MessageMarks.tsx';
import { Avatar } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { useKeysCover, useKeysUp, useWindowKeysCover } from '../../components/keyboardWatch.ts';
import {
  fullWindow,
  answerCap,
  pinnedAnswerCap,
} from '../../components/messages/conversationScrollRules.ts';
import { useWindowOrigin } from '../../components/Screen.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { SendButton } from '../../components/messages/Composer.tsx';
import {
  CONVERSATION_SIDE,
  ConversationScroll,
} from '../../components/messages/ConversationScroll.tsx';
import { NoticeStatus } from '../../components/messages/NoticeStatus.tsx';
import { PhoneBar } from '../../components/messages/PhoneBar.tsx';
import { isTablet } from '../../layout/classify.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { deliveriesOf } from '../changeNoteMarks/changeNoteMarksRules.ts';
import {
  LONG_DRAFT,
  talkGuest,
  TALK_SEEN_AT,
  talkEntries,
  UNMATCHED_ADDRESS,
  unmatchedEntries,
  wholeScroll,
  type TalkArrangement,
  type TalkDraft,
  type TalkEntry,
  type TalkHistory,
  type TalkLanguage,
  type TalkSender,
} from './conversationTextSizeRules.ts';
import { UnmatchedAction, WhoIsThis } from './UnmatchedSender.tsx';

export interface ConversationTextSizeStart {
  language: TalkLanguage;
  history: TalkHistory;
  arrangement: TalkArrangement;
  seen: boolean;
  /** Which listed guest, as the Messages list at text size opens it (sc-193351). */
  guest: number;
  draft: TalkDraft;
  /** Write your answer takes the focus as the screen opens, so the keys come up with it. */
  focus: boolean;
  /** A listed guest's conversation, or an email sender Soirely could not match (sc-195818). */
  sender: TalkSender;
}

/** A guest's conversation at the phone's own text size: from 1.35 on a phone, and at every size on a phone under 660 tall in portrait, the header, the transcript, the reply notice and Write your answer share one scroll, so no line is out of reach; otherwise, and on a tablet, the header and reply stay pinned (sc-191235). With the keys up the screen ends at their top edge; in the one scroll the composer stays above them as the draft grows, and pinned the field grows only into the room above them less a transcript line (sc-193359). The arrangement is chosen with the keys down and held while they are up. */
export function ConversationTextSizeScreen({ start }: { start: ConversationTextSizeStart }) {
  const { i18n } = useTranslation();
  const words = useMemo(
    () => i18n.cloneInstance({ lng: start.language, initAsync: false }),
    [i18n, start.language],
  );

  return (
    <I18nextProvider i18n={words}>
      <Conversation start={start} />
    </I18nextProvider>
  );
}

function Conversation({ start }: { start: ConversationTextSizeStart }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { fontScale, height, width } = useWindowDimensions();
  const { kind } = useLayout();
  const phone = !isTablet(kind);
  const keysUp = useKeysUp();
  const fullSize = fullWindow(Platform.OS, { width, height }, Dimensions.get('screen'));
  const [held, setHeld] = useState(fullSize);
  if (!keysUp && (held.width !== fullSize.width || held.height !== fullSize.height)) {
    setHeld(fullSize);
  }
  const whole = wholeScroll(start.arrangement, fontScale, kind, held);
  const [draft, setDraft] = useState(start.draft === 'long' ? LONG_DRAFT[start.language] : '');
  const [focused, setFocused] = useState(false);
  const screenRef = useRef<ViewInstance>(null);
  const windowCover = useWindowKeysCover(height, keysUp);
  // Android's window shrinks to the keys' top while the page under it does not, so the window
  // reads nothing covered: there the page is measured against the keys, as KeysClear does.
  const measured = useKeysCover(screenRef, useWindowOrigin(), { on: Platform.OS === 'android' });
  const cover = Platform.OS === 'android' ? measured.cover : windowCover;
  const typing = focused && cover > 0;
  const answerRef = useRef<TextInputInstance>(null);
  // On iOS the focus must follow useKeysUp and useWindowKeysCover subscribing, so it is not
  // autoFocus. On Android autoFocus stays: TextField holds it and raises the keys once the
  // field is bound, which a bare focus() at mount skips.
  useEffect(() => {
    if (start.focus && Platform.OS === 'ios') answerRef.current?.focus();
  }, [start.focus]);
  const [viewport, setViewport] = useState(0);
  const [screenHeight, setScreenHeight] = useState(0);
  const [headHeight, setHeadHeight] = useState(0);
  const [noticeFoot, setNoticeFoot] = useState(0);
  const paddingBottom =
    cover > 0 ? cover + tokens.spaceSm : Math.max(insets.bottom, tokens.spaceLg);
  const room = screenHeight - insets.top - paddingBottom - headHeight - noticeFoot - tokens.spaceXs;
  const cap = whole
    ? answerCap(true, typing, viewport, tokens.sizeHit)
    : pinnedAnswerCap(typing, screenHeight === 0 ? 0 : room, Platform.OS, fontScale);
  const [done, setDone] = useState(false);
  const headRef = useRef<TextHandle>(null);
  const unmatched = start.sender === 'unmatched';
  const entries = unmatched
    ? unmatchedEntries(start.language)
    : talkEntries(start.language, start.history, deliveriesOf('both'), start.guest);
  const listed = talkGuest(start.guest);
  const guest = unmatched ? UNMATCHED_ADDRESS : listed.name;
  const headLine = unmatched ? t('eventMessages.notMatched') : listed.phone;
  const opener = useRef<ViewInstance>(null);
  const [picking, setPicking] = useState(false);
  const [tried, setTried] = useState<string | null>(null);

  const mark = (
    <TextAction
      label={t(done ? 'eventMessages.markAsWaiting' : 'eventMessages.markAsDone')}
      {...(done ? {} : { glyph: 'tick' as const })}
      onPress={() => setDone((was) => !was)}
      testID="demo.conversationTextSize.done"
    />
  );

  const head = phone ? (
    <View
      style={styles.phoneHead}
      onLayout={(event) => setHeadHeight(event.nativeEvent.layout.height)}
    >
      <PhoneBar
        title={guest}
        onBack={() => router.back()}
        backLabel={t('eventNav.messages')}
        headRef={headRef}
        headFirst
        startTitle={!unmatched || whole}
        wrapTitle={!unmatched || whole}
        detail={
          <Text size={14} weight="semibold" wholeLines={1.4} style={styles.secondary}>
            {headLine}
          </Text>
        }
        detailActions={mark}
        testID="demo.conversationTextSize.back"
      />
    </View>
  ) : (
    <View
      style={styles.header}
      onLayout={(event) => setHeadHeight(event.nativeEvent.layout.height)}
    >
      {unmatched ? (
        <Avatar initials="?" side={44} tone={0} />
      ) : (
        <Avatar name={guest} side={44} tone={0} />
      )}
      <View style={styles.grow}>
        <Text
          ref={headRef}
          size={18}
          weight="bold"
          accessibilityRole="header"
          numberOfLines={unmatched ? 1 : undefined}
          wholeLines={unmatched ? false : 1.25}
        >
          {guest}
        </Text>
        <Text size={13.5} style={styles.secondary}>
          {headLine}
        </Text>
      </View>
      {mark}
    </View>
  );

  const reply = unmatched ? (
    <View style={styles.answer} testID="demo.conversationTextSize.reply">
      <Text size={14} style={styles.secondary}>
        {t('eventMessages.matchToAnswer')}
      </Text>
    </View>
  ) : (
    <View style={styles.answer} testID="demo.conversationTextSize.reply">
      <View
        style={styles.line}
        onLayout={(event) => {
          const { y, height: lineHeight } = event.nativeEvent.layout;
          setNoticeFoot(y + lineHeight);
        }}
      >
        <MessageGlyph name="page" size={15} ink={tokens.colorInkSecondary} />
        <Text
          size={13.5}
          style={[styles.secondary, styles.grow]}
          testID="demo.conversationTextSize.notice"
        >
          {t('eventMessages.answerLine', {
            name: guest,
            channel: answerChannelWord('sms', t),
          })}
        </Text>
      </View>
      <View style={styles.inputRow}>
        <TextField
          value={draft}
          placeholder={t('eventMessages.writeAnswer')}
          accessibilityLabel={t('eventMessages.yourAnswer')}
          onChangeText={setDraft}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          ref={answerRef}
          multiline
          autoFocus={Platform.OS === 'android' && start.focus}
          scrollEnabled={cap != null}
          style={[styles.input, cap != null && { maxHeight: cap }, focused && styles.active]}
          testID="demo.conversationTextSize.answer"
        />
        <SendButton on={false} why={null} testID="demo.conversationTextSize.send" />
      </View>
    </View>
  );

  const transcript = (
    <>
      <DemoOnly title="Stand in for the conversation only. Nothing is sent: Send stays off and the draft stays on this screen.">
        <Text size={tokens.typeSmall.size} testID="demo.conversationTextSize.arrangement">
          {`Text size ${fontScale.toFixed(2)} · window ${Math.round(held.height)} · ${
            whole ? 'one scroll' : 'header and reply pinned'
          }${cover > 0 ? ' · keyboard open' : ''}`}
        </Text>
      </DemoOnly>
      {entries.map((entry) => (
        <Entry key={entry.id} entry={entry} seen={start.seen} language={start.language} />
      ))}
      {unmatched && (
        <UnmatchedAction opener={opener} onChoose={() => setPicking(true)} tried={tried} />
      )}
    </>
  );

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: insets.top,
          paddingBottom,
          paddingLeft: insets.left + CONVERSATION_SIDE,
          paddingRight: insets.right + CONVERSATION_SIDE,
        },
      ]}
      ref={screenRef}
      onLayout={(event) => {
        setScreenHeight(event.nativeEvent.layout.height);
        measured.measure();
      }}
      testID={whole ? 'demo.conversationTextSize.whole' : 'demo.conversationTextSize.pinned'}
    >
      <ConversationScroll
        whole={whole}
        typing={typing}
        header={head}
        reply={reply}
        viewport={setViewport}
        testID="demo.conversationTextSize.scroll"
      >
        {transcript}
      </ConversationScroll>
      {picking && (
        <WhoIsThis
          phone={phone}
          opener={opener}
          onClose={() => setPicking(false)}
          onConfirm={(name) => {
            setTried(name);
            setPicking(false);
          }}
        />
      )}
    </View>
  );
}

function Entry({
  entry,
  seen,
  language,
}: {
  entry: TalkEntry;
  seen: boolean;
  language: TalkLanguage;
}) {
  const { t } = useTranslation();

  switch (entry.kind) {
    case 'day':
      return (
        <View style={styles.day}>
          <View style={styles.rule} />
          <Text size={12.5} weight="semibold" style={styles.secondary}>
            {entry.words}
          </Text>
          <View style={styles.rule} />
        </View>
      );
    case 'change':
      return (
        <View style={styles.right}>
          <View style={styles.stub} testID="demo.conversationTextSize.change">
            <MessageGlyph name="group" size={16} ink={tokens.colorInkSecondary} />
            <View style={styles.grow}>
              <Text size={14} weight="semibold">
                {entry.subject}
              </Text>
              <Text size={13} style={styles.secondary}>{`${entry.sentBy} · ${entry.at}`}</Text>
              {entry.deliveries.map((delivery) => (
                <NoticeStatus
                  key={delivery.channel}
                  delivery={delivery}
                  language={language}
                  alignWithFirstLine
                  testID={`demo.conversationTextSize.status.${delivery.channel}`}
                />
              ))}
              <Text size={13} style={styles.secondary} testID="demo.conversationTextSize.seen">
                {seen
                  ? t('eventMessages.pageSeenAt', { time: TALK_SEEN_AT })
                  : t('eventMessages.pageNotSeen')}
              </Text>
            </View>
          </View>
        </View>
      );
    case 'theirs':
    case 'answer': {
      const theirs = entry.kind === 'theirs';

      return (
        <View style={theirs ? styles.left : styles.right}>
          <View style={theirs ? styles.guest : styles.host}>
            <Text
              size={15.5}
              weight="medium"
              wholeLines={1.45}
              style={theirs ? undefined : styles.onAccent}
            >
              {entry.text}
            </Text>
          </View>
          <View style={[styles.meta, !theirs && styles.answerMeta]}>
            <WhereMark
              where={theirs ? (entry.where ?? 'sms') : 'page'}
              ink={tokens.colorInkSecondary}
            />
            <Text
              size={13}
              wholeLines={1.45}
              style={[styles.secondary, !theirs && styles.answerMetaWords]}
            >
              {(entry.kind === 'answer'
                ? [t('eventMessages.onGuestPage'), entry.sentBy, entry.at]
                : [
                    t(entry.where === 'email' ? 'eventMessages.email' : 'eventMessages.sms'),
                    entry.at,
                  ]
              ).join(' · ')}
            </Text>
          </View>
        </View>
      );
    }
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorPage },
  grow: { flex: 1, minWidth: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceMd,
  },
  phoneHead: { marginHorizontal: -CONVERSATION_SIDE },
  secondary: { color: tokens.colorInkSecondary },
  onAccent: { color: tokens.colorInkOnDark },
  day: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd },
  rule: { flex: 1, height: 1, backgroundColor: tokens.colorBorder },
  left: { alignItems: 'flex-start', gap: tokens.spaceXs },
  right: { alignItems: 'flex-end', gap: tokens.spaceXs },
  guest: {
    width: 'auto',
    maxWidth: '82%',
    paddingVertical: tokens.spaceMd,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderBottomLeftRadius: tokens.spaceXs,
    backgroundColor: tokens.colorInsetBorder,
  },
  host: {
    width: 'auto',
    maxWidth: '86%',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderBottomRightRadius: tokens.spaceXs,
    backgroundColor: tokens.colorAccent,
  },
  stub: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    maxWidth: '86%',
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.spaceXl,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
  },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 5, rowGap: 2 },
  answerMeta: { justifyContent: 'flex-end' },
  answerMetaWords: { flexShrink: 1, textAlign: 'right' },
  answer: { gap: tokens.spaceXs, paddingTop: tokens.spaceSm },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: tokens.spaceMd },
  input: {
    flex: 1,
    minHeight: tokens.sizeHit,
    paddingHorizontal: 14,
    paddingVertical: tokens.spaceMd,
    borderRadius: 22,
    borderWidth: 1.5,
    fontSize: 16,
  },
  active: { borderWidth: 2, borderColor: tokens.colorAccent },
});
