import { answerChannelWord } from '@soirely/domain';
import { router } from 'expo-router';
import { Fragment, useMemo, useRef, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import {
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextField } from '../../components/Field.tsx';
import { MessageGlyph, WhereMark } from '../../components/MessageMarks.tsx';
import { Avatar } from '../../components/SettingsParts.tsx';
import { TextAction } from '../../components/SummaryRows.tsx';
import { Text, type TextHandle } from '../../components/Text.tsx';
import { SendButton } from '../../components/messages/Composer.tsx';
import { NoticeStatus } from '../../components/messages/NoticeStatus.tsx';
import { PhoneBar } from '../../components/messages/PhoneBar.tsx';
import { isTablet } from '../../layout/classify.ts';
import { useLayout } from '../../layout/useLayout.ts';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { deliveriesOf } from '../changeNoteMarks/changeNoteMarksRules.ts';
import {
  TALK_GUEST,
  TALK_PHONE,
  TALK_SEEN_AT,
  landingOffset,
  talkEntries,
  wholeScroll,
  type TalkArrangement,
  type TalkEntry,
  type TalkHistory,
  type TalkLanguage,
} from './conversationTextSizeRules.ts';

export interface ConversationTextSizeStart {
  language: TalkLanguage;
  history: TalkHistory;
  arrangement: TalkArrangement;
  seen: boolean;
}

/** A guest's conversation at the phone's own text size: from 1.35 on a phone the header, the transcript, the reply notice and Write your answer share one scroll, so no line is out of reach; below it, and on a tablet, the header and reply stay pinned as today (sc-191235). */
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
  const { fontScale } = useWindowDimensions();
  const { kind } = useLayout();
  const phone = !isTablet(kind);
  const whole = wholeScroll(start.arrangement, fontScale, kind);
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const [done, setDone] = useState(false);
  const headRef = useRef<TextHandle>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const newest = useRef<ViewInstance>(null);
  const inSight = useRef(0);
  const landed = useRef(false);
  const entries = talkEntries(start.language, start.history, deliveriesOf('both'));

  const land = () => {
    if (landed.current || inSight.current === 0) return;
    const content = scroll.current?.getInnerViewRef();
    if (!whole) {
      landed.current = true;
      scroll.current?.scrollToEnd({ animated: false });
      return;
    }
    if (content == null || newest.current == null) return;
    landed.current = true;
    newest.current.measureLayout(content, (_x, y, _width, height) =>
      scroll.current?.scrollTo({
        y: landingOffset(y + height, inSight.current, tokens.spaceLg),
        animated: false,
      }),
    );
  };

  const mark = (
    <TextAction
      label={t(done ? 'eventMessages.markAsWaiting' : 'eventMessages.markAsDone')}
      {...(done ? {} : { glyph: 'tick' as const })}
      onPress={() => setDone((was) => !was)}
      testID="demo.conversationTextSize.done"
    />
  );

  const head = phone ? (
    <View style={styles.phoneHead}>
      <PhoneBar
        title={TALK_GUEST}
        onBack={() => router.back()}
        backLabel={t('eventNav.messages')}
        headRef={headRef}
        headFirst
        startTitle
        wrapTitle
        detail={
          <Text size={14} weight="semibold" wholeLines={1.4} style={styles.secondary}>
            {TALK_PHONE}
          </Text>
        }
        detailActions={mark}
        testID="demo.conversationTextSize.back"
      />
    </View>
  ) : (
    <View style={styles.header}>
      <Avatar name={TALK_GUEST} side={44} tone={0} />
      <View style={styles.grow}>
        <Text ref={headRef} size={18} weight="bold" accessibilityRole="header" wholeLines={1.25}>
          {TALK_GUEST}
        </Text>
        <Text size={13.5} style={styles.secondary}>
          {TALK_PHONE}
        </Text>
      </View>
      {mark}
    </View>
  );

  const reply = (
    <View style={styles.answer} testID="demo.conversationTextSize.reply">
      <View style={styles.line}>
        <MessageGlyph name="page" size={15} ink={tokens.colorInkSecondary} />
        <Text
          size={13.5}
          style={[styles.secondary, styles.grow]}
          testID="demo.conversationTextSize.notice"
        >
          {t('eventMessages.answerLine', {
            name: TALK_GUEST,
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
          multiline
          style={[styles.input, !whole && styles.capped, focused && styles.active]}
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
          {`Text size ${fontScale.toFixed(2)} · ${
            whole ? 'one scroll' : 'header and reply pinned'
          }`}
        </Text>
      </DemoOnly>
      {entries.map((entry, index) => (
        <Fragment key={entry.id}>
          <Entry entry={entry} seen={start.seen} language={start.language} />
          {index === entries.length - 1 && <View ref={newest} collapsable={false} />}
        </Fragment>
      ))}
    </>
  );

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, tokens.spaceLg),
          paddingLeft: insets.left + tokens.spaceXxl,
          paddingRight: insets.right + tokens.spaceXxl,
        },
      ]}
      testID={whole ? 'demo.conversationTextSize.whole' : 'demo.conversationTextSize.pinned'}
    >
      {!whole && head}
      <ScrollView
        ref={scroll}
        style={styles.fill}
        contentContainerStyle={whole ? styles.wholeStream : styles.stream}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        onLayout={(event) => {
          inSight.current = event.nativeEvent.layout.height;
          land();
        }}
        onContentSizeChange={land}
        testID="demo.conversationTextSize.scroll"
      >
        {whole && head}
        {transcript}
        {whole && reply}
      </ScrollView>
      {!whole && reply}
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
            <WhereMark where={theirs ? 'sms' : 'page'} ink={tokens.colorInkSecondary} />
            <Text
              size={13}
              wholeLines={1.45}
              style={[styles.secondary, !theirs && styles.answerMetaWords]}
            >
              {(entry.kind === 'answer'
                ? [t('eventMessages.onGuestPage'), entry.sentBy, entry.at]
                : [t('eventMessages.sms'), entry.at]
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
  fill: { flex: 1, minHeight: 0 },
  grow: { flex: 1, minWidth: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceMd,
  },
  phoneHead: { marginHorizontal: -tokens.spaceXxl },
  stream: { flexGrow: 1, justifyContent: 'flex-end', gap: 14, paddingVertical: tokens.spaceMd },
  wholeStream: { flexGrow: 1, gap: 14, paddingBottom: tokens.spaceMd },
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
  capped: { maxHeight: 140 },
  active: { borderWidth: 2, borderColor: tokens.colorAccent },
});
