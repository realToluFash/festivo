import { channelWord, conversationNoticeNotSentKey } from '@soirely/domain';
import { useMemo, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  type TextLayoutEvent,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeliveryMark, MessageGlyph } from '../../components/MessageMarks.tsx';
import { Text } from '../../components/Text.tsx';
import { DemoOnly } from '../../steps/Lines.tsx';
import { tokens } from '../../theme/tokens.ts';
import { NavBar } from '../DemoScreen.tsx';
import {
  CHANNELS,
  LANGUAGES,
  WIDTHS,
  deliveriesOf,
  stageWidth,
  type NoteChannels,
  type NoteDelivery,
  type NoteLanguage,
  type NoteWidth,
} from './changeNoteMarksRules.ts';

export interface ChangeNoteMarksStart {
  width: NoteWidth;
  language: NoteLanguage;
  channels: NoteChannels;
  seen: boolean;
}

const LINE = 13 * 1.45;
const MARK = 14;

/** Sample data: the change's subject is the note's first line, as the conversation reads it. */
const SUBJECT: Record<NoteLanguage, string> = {
  en: 'The start time has moved to 18:30',
  fr: 'L’heure de début passe à 18:30',
};
const GUEST = 'Chiamaka Obi';
const SENT_BY = 'Tolu Adeyemi';
const SENT_AT = '17:40';
const SEEN_AT = '19:02';

/** A guest's conversation in the app with a sent change note: each channel's mark beside the first line of its own result, the continuation under the words, then the guest-page seen line (sc-189078). */
export function ChangeNoteMarksScreen({ start }: { start: ChangeNoteMarksStart }) {
  const { i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [width, setWidth] = useState(start.width);
  const [language, setLanguage] = useState(start.language);
  const [channels, setChannels] = useState(start.channels);
  const [seen, setSeen] = useState(start.seen);
  const [lines, setLines] = useState<Record<string, number>>({});
  const words = useMemo(
    () => i18n.cloneInstance({ lng: language, initAsync: false }),
    [i18n, language],
  );
  const stage = stageWidth(width, window.width);
  const deliveries = deliveriesOf(channels);
  const drawn = deliveries
    .map((delivery) => `${delivery.channel}: ${lines[delivery.channel] ?? 0} line(s)`)
    .join(', ');

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <NavBar />
      <ScrollView horizontal contentContainerStyle={styles.stageRow}>
        <I18nextProvider i18n={words}>
          <View style={[styles.stage, { width: stage }]} testID="demo.changeNoteMarks.stage">
            <Text size={tokens.typeSmall.size} weight="semibold" style={styles.caption}>
              {`${GUEST} · ${stage} wide`}
            </Text>
            <ChangeNote
              language={language}
              deliveries={deliveries}
              seen={seen}
              onLines={(channel, count) =>
                setLines((was) => (was[channel] === count ? was : { ...was, [channel]: count }))
              }
            />
          </View>
        </I18nextProvider>
      </ScrollView>
      <View style={styles.page}>
        <DemoOnly title="Stand in for the phone’s width, the app’s language and the guest’s delivery results. A guest with a mobile number and no email address; nothing is sent and no string is added.">
          <Choices heading="Width" options={WIDTHS} chosen={width} onChoose={setWidth} id="width" />
          <Choices
            heading="Language"
            options={LANGUAGES}
            chosen={language}
            onChoose={setLanguage}
            id="language"
          />
          <Choices
            heading="Channels"
            options={CHANNELS}
            chosen={channels}
            onChoose={setChannels}
            id="channels"
          />
          <Choices
            heading="Their page"
            options={[
              { key: 'no', label: 'Not opened yet' },
              { key: 'yes', label: 'Opened for the first time' },
            ]}
            chosen={seen ? 'yes' : 'no'}
            onChoose={(key) => setSeen(key === 'yes')}
            id="seen"
          />
          <Text
            size={tokens.typeSmall.size}
            style={styles.secondary}
            testID="demo.changeNoteMarks.drawn"
          >
            {`Each result is drawn on ${drawn}; its mark sits beside the first.`}
          </Text>
        </DemoOnly>
      </View>
    </ScrollView>
  );
}

function ChangeNote({
  language,
  deliveries,
  seen,
  onLines,
}: {
  language: NoteLanguage;
  deliveries: readonly NoteDelivery[];
  seen: boolean;
  onLines: (channel: string, count: number) => void;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.right}>
      <View style={styles.stub} testID="demo.changeNoteMarks.note">
        <MessageGlyph name="group" size={16} ink={tokens.colorInkSecondary} />
        <View style={styles.grow}>
          <Text size={14} weight="semibold">
            {SUBJECT[language]}
          </Text>
          <Text size={13} style={styles.secondary}>{`${SENT_BY} · ${SENT_AT}`}</Text>
          {deliveries.map((delivery) => (
            <NoticeStatus
              key={delivery.channel}
              delivery={delivery}
              language={language}
              onLines={(count) => onLines(delivery.channel, count)}
            />
          ))}
          <Text size={13} style={styles.secondary} testID="demo.changeNoteMarks.seen">
            {seen
              ? t('eventMessages.pageSeenAt', { time: SEEN_AT })
              : t('eventMessages.pageNotSeen')}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** The mark in a box as tall as the first line the words draw at this text size, the words in the rest of the row: a wrapped result continues under its words, never under the mark. */
function NoticeStatus({
  delivery,
  language,
  onLines,
}: {
  delivery: NoteDelivery;
  language: NoteLanguage;
  onLines: (count: number) => void;
}) {
  const { t } = useTranslation();
  const [firstLine, setFirstLine] = useState(LINE);
  const off = delivery.state === 'not_sent';
  const state = off
    ? t(`eventMessages.${conversationNoticeNotSentKey(delivery, false)}`, {
        language: t(`languageNamesInSentence.${language}`),
      })
    : t('eventMessages.stateDelivered');
  const words = [
    channelWord(delivery.channel, t),
    off ? t('eventMessages.stateNotSent') : null,
    state,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View
      style={styles.status}
      accessible
      accessibilityLabel={words}
      testID={`demo.changeNoteMarks.status.${delivery.channel}`}
    >
      <View style={[styles.markBox, { height: firstLine }]}>
        <DeliveryMark mark={off ? 'notsent' : 'delivered'} side={MARK} />
      </View>
      <Text
        size={13}
        style={[styles.secondary, styles.statusWords]}
        accessible={false}
        onTextLayout={(event: TextLayoutEvent) => {
          const drawn = event.nativeEvent.lines;
          onLines(drawn.length);
          if (drawn[0] != null && drawn[0].height > 0) setFirstLine(drawn[0].height);
        }}
      >
        {words}
      </Text>
    </View>
  );
}

function Choices<Key extends string>({
  heading,
  options,
  chosen,
  onChoose,
  id,
}: {
  heading: string;
  options: readonly { key: Key; label: string }[];
  chosen: Key;
  onChoose: (key: Key) => void;
  id: string;
}) {
  return (
    <View style={styles.choices}>
      <Text size={tokens.typeSmall.size} weight="semibold" style={styles.secondary}>
        {heading}
      </Text>
      <View style={styles.options}>
        {options.map((option) => {
          const on = option.key === chosen;

          return (
            <Pressable
              key={option.key}
              onPress={() => onChoose(option.key)}
              style={({ pressed }) => [
                styles.option,
                on && styles.optionOn,
                pressed && styles.pressed,
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              testID={`demo.changeNoteMarks.${id}.${option.key}`}
            >
              <Text size={tokens.typeSmall.size} weight="semibold">
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tokens.colorCard },
  stageRow: { flexGrow: 1, justifyContent: 'center' },
  stage: {
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceLg,
    paddingHorizontal: tokens.spaceLg,
    backgroundColor: tokens.colorPage,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: tokens.colorBorder,
  },
  caption: { color: tokens.colorInkSecondary },
  right: { alignItems: 'flex-end' },
  stub: {
    maxWidth: '86%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceSm,
    paddingVertical: tokens.spaceSm,
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.spaceXl,
    borderWidth: 1.5,
    borderColor: tokens.colorBorder,
  },
  grow: { flex: 1, minWidth: 0 },
  status: { flexDirection: 'row', alignItems: 'flex-start', columnGap: 5 },
  markBox: { justifyContent: 'center' },
  statusWords: { flexShrink: 1, lineHeight: LINE },
  page: { paddingHorizontal: tokens.spaceXxl, paddingTop: tokens.spaceLg },
  secondary: { color: tokens.colorInkSecondary },
  choices: { gap: tokens.spaceXs, width: '100%' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spaceXs },
  option: {
    minHeight: tokens.sizeHit,
    justifyContent: 'center',
    paddingHorizontal: tokens.spaceLg,
    borderRadius: tokens.radiusPill,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.colorInkSecondary,
    backgroundColor: tokens.colorCard,
  },
  optionOn: { backgroundColor: tokens.colorAccentTint },
  pressed: { opacity: 0.7 },
});
