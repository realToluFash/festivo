import { type OrganisationEvent } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { dateLocale } from '../i18n/index.ts';
import type { ConversationBadge } from '../kit/conversationBadge.ts';
import {
  type ConversationCountsRead,
  type DatesLoad,
  type EventNeed,
  eventNeeds,
  needsSummary,
} from '../kit/eventNeeds.ts';
import { rereadOrganisations } from '../signedIn.ts';
import { dayWords } from '../kit/todayMoment.ts';
import { tokens } from '../theme/tokens.ts';
import { Glyph } from './Glyph.tsx';
import { useReadOut } from './ReadOut.tsx';
import { Text } from './Text.tsx';
import { TextAction } from './SummaryRows.tsx';
import type { TimelineRead } from './Timeline.tsx';
import { Panel, SectionHead } from './TodayParts.tsx';

const SHORT_DAY: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };

export function EventNeeds({
  event,
  timeline: { load, now, retried, retry },
  messages,
  onRetryMessages,
  onOpenMessages,
}: {
  event: OrganisationEvent;
  timeline: TimelineRead;
  messages: ConversationCountsRead | null;
  onRetryMessages: () => void;
  onOpenMessages: () => void;
}) {
  const { t } = useTranslation();
  const locale = dateLocale();
  useReadOut(load.kind === 'failed' && retried ? t('timeline.failed') : null, {
    quietAtMount: true,
  });
  const rows =
    load.kind === 'loaded'
      ? eventNeeds(
          load.timeline.milestones,
          event,
          load.timeline.timeZone,
          now,
          locale,
          (day, withYear) =>
            dayWords(day, locale, withYear ? { ...SHORT_DAY, year: 'numeric' } : SHORT_DAY),
          t,
        )
      : [];

  return (
    <EventNeedsCard
      dates={load.kind}
      rows={rows}
      messages={messages}
      onRetryDates={retry}
      onRetryMessages={() => {
        void rereadOrganisations();
        onRetryMessages();
      }}
      onOpenMessages={onOpenMessages}
      t={t}
    />
  );
}

export function EventNeedsCard({
  dates,
  rows,
  messages,
  onRetryDates,
  onRetryMessages,
  onOpenMessages,
  t,
}: {
  dates: DatesLoad;
  rows: readonly EventNeed[];
  messages: ConversationCountsRead | null;
  onRetryDates: () => void;
  onRetryMessages: () => void;
  onOpenMessages: () => void;
  t: TFunction;
}) {
  const { entry, total, allClear, heading, messagesLoading, messagesError } = needsSummary(
    rows.length,
    dates,
    messages,
    t,
  );
  const datesBelow = rows.length > 0 || dates !== 'loaded' || allClear;
  const retryLabel = t('timeline.retry');

  return (
    <View testID="event.needsYou">
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={heading}
        testID="event.needsYou.heading"
      >
        <SectionHead
          title={t('todayScreen.needsYou')}
          {...(total != null && total > 0 ? { count: total } : {})}
          top={0}
        />
      </View>
      <Panel>
        {messagesLoading && (
          <Text
            size={15}
            weight="medium"
            style={[styles.secondary, styles.line, datesBelow && styles.ruled]}
            testID="event.needsYou.messagesLoading"
          >
            {t('eventMessages.overviewLoading')}
          </Text>
        )}
        {entry != null && (
          <MessagesRow
            entry={entry}
            title={t('eventNav.messages')}
            last={!datesBelow && messagesError == null}
            onOpen={onOpenMessages}
          />
        )}
        {messagesError != null && (
          <Failed
            words={messagesError}
            retryLabel={retryLabel}
            onRetry={onRetryMessages}
            testID="event.needsYou.messagesRetry"
            ruled={datesBelow}
          />
        )}
        {dates === 'loading' && (
          <Text
            size={15}
            weight="medium"
            style={[styles.secondary, styles.line]}
            testID="event.needsYou.loading"
          >
            {t('timeline.loading')}
          </Text>
        )}
        {dates === 'failed' && (
          <Failed
            words={t('timeline.failed')}
            retryLabel={retryLabel}
            onRetry={onRetryDates}
            testID="event.needsYou.retry"
          />
        )}
        {allClear && (
          <View style={styles.clear} testID="event.needsYou.nothing">
            <View style={styles.tick}>
              <Glyph name="tick" size={22} ink={tokens.colorAccentText} weight={2.6} />
            </View>
            <Text size={16} weight="semibold" style={styles.fill}>
              {t('todayScreen.nothingNeedsYou')}
            </Text>
          </View>
        )}
        {rows.map((need, index) => (
          <Row
            key={need.key}
            need={need}
            label={t('todayScreen.needRowHere', { title: need.title, due: need.due })}
            last={index === rows.length - 1}
          />
        ))}
      </Panel>
    </View>
  );
}

function Row({ need, last, label }: { need: EventNeed; last: boolean; label: string }) {
  return (
    <View
      style={[styles.row, !last && styles.ruled]}
      accessible
      accessibilityLabel={label}
      testID="event.needsYou.row"
    >
      <Text size={16} weight="semibold">
        {need.title}
      </Text>
      <View style={styles.due}>
        {need.late && <Glyph name="clock" size={13} ink={tokens.colorBroken} weight={2.4} />}
        <Text
          size={14}
          weight={need.late ? 'semibold' : 'medium'}
          style={need.late ? styles.late : styles.secondary}
        >
          {need.due}
        </Text>
      </View>
    </View>
  );
}

function MessagesRow({
  entry,
  title,
  last,
  onOpen,
}: {
  entry: ConversationBadge;
  title: string;
  last: boolean;
  onOpen: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        styles.entry,
        !last && styles.ruled,
        pressed && styles.pressed,
      ]}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={entry.name}
      testID="event.needsYou.messages"
    >
      <View style={styles.tick}>
        <Glyph name="chat" size={20} ink={tokens.colorAccentText} weight={2.2} />
      </View>
      <View style={styles.fill}>
        <Text size={16} weight="semibold">
          {title}
        </Text>
        <Text size={14} weight="medium" style={styles.secondary}>
          {entry.words}
        </Text>
      </View>
      <Glyph name="chevron" size={16} ink={tokens.colorInkSecondary} weight={2.4} />
    </Pressable>
  );
}

function Failed({
  words,
  retryLabel,
  onRetry,
  testID,
  ruled = false,
}: {
  words: string;
  retryLabel: string;
  onRetry: () => void;
  testID: string;
  ruled?: boolean;
}) {
  return (
    <View style={[styles.line, ruled && styles.ruled]}>
      <Text size={15} weight="medium">
        {words}
      </Text>
      <TextAction label={retryLabel} onPress={onRetry} testID={testID} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pressed: { opacity: tokens.opacityPressed },
  secondary: { color: tokens.colorInkSecondary },
  late: { color: tokens.colorBroken },
  line: { paddingVertical: tokens.spaceLg },
  ruled: { borderBottomWidth: 1, borderBottomColor: tokens.colorBorder },
  row: { gap: tokens.spaceHair, paddingVertical: tokens.spaceLg },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacePillEnd,
    minHeight: tokens.sizeHit,
  },
  due: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXxs },
  clear: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacePillEnd,
    paddingVertical: tokens.spacePillEnd,
  },
  tick: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    backgroundColor: tokens.colorAccentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
