import { type OrganisationEvent } from '@soirely/api-client';
import type { TFunction } from 'i18next';
import type { Ref } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { useTranslation } from 'react-i18next';

import { dateLocale } from '../i18n/index.ts';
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
import { Glyph, type GlyphName } from './Glyph.tsx';
import { HeardAsOne } from './HeardAsOne.tsx';
import { useReadOut } from './ReadOut.tsx';
import { RetryFocus, useRetryFocus } from './RetryFocus.tsx';
import { Text } from './Text.tsx';
import { TextAction } from './SummaryRows.tsx';
import type { TimelineRead } from './Timeline.tsx';
import { Panel, SectionHead } from './TodayParts.tsx';

const CARD_ID = 'event.needsYou';
const DATES_RETRY_ID = 'event.needsYou.retry';
const OPENS_PREFIX = 'event.needsYou.opens.';
const SHORT_DAY: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };

export function EventNeeds({
  event,
  timeline: { load, now, retried, retry },
  messages,
  onRetryMessages,
  onOpenMessages,
  onOpenSeating,
  onOpenKitchen,
  kitchenRef,
}: {
  event: OrganisationEvent;
  timeline: TimelineRead;
  messages: ConversationCountsRead | null;
  onRetryMessages: () => void;
  onOpenMessages: () => void;
  onOpenSeating: () => void;
  onOpenKitchen: () => void;
  kitchenRef: Ref<ViewInstance>;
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
      onOpenSeating={onOpenSeating}
      onOpenKitchen={onOpenKitchen}
      kitchenRef={kitchenRef}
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
  onOpenSeating,
  onOpenKitchen,
  kitchenRef,
  t,
}: {
  dates: DatesLoad;
  rows: readonly EventNeed[];
  messages: ConversationCountsRead | null;
  onRetryDates: () => void;
  onRetryMessages: () => void;
  onOpenMessages: () => void;
  onOpenSeating: () => void;
  /** Without it, as in a demo with no Kitchen sheet, the kitchen's row opens nothing. */
  onOpenKitchen?: () => void;
  kitchenRef?: Ref<ViewInstance>;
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
  const { asked, retry, retryRef } = useRetryFocus(onRetryDates);

  return (
    <View testID="event.needsYou" nativeID={CARD_ID}>
      <HeardAsOne said={heading} accessibilityRole="header" testID="event.needsYou.heading">
        <SectionHead
          title={t('todayScreen.needsYou')}
          {...(total != null && total > 0 ? { count: total } : {})}
          top={0}
        />
      </HeardAsOne>
      <Panel>
        {messagesLoading && (
          <Loading
            words={t('eventMessages.overviewLoading')}
            ruled={datesBelow}
            testID="event.needsYou.messagesLoading"
          />
        )}
        {entry != null && (
          <OpenRow
            glyph="chat"
            title={t('eventNav.messages')}
            line={entry.words}
            label={entry.name}
            last={!datesBelow && messagesError == null}
            onPress={onOpenMessages}
            testID="event.needsYou.messages"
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
        <RetryFocus
          asked={asked}
          pending={dates === 'loading'}
          retryId={DATES_RETRY_ID}
          cardId={CARD_ID}
          rowPrefix={OPENS_PREFIX}
        >
          {dates === 'loading' && (
            <Loading words={t('timeline.loading')} testID="event.needsYou.loading" />
          )}
          {dates === 'failed' && (
            <Failed
              words={t('timeline.failed')}
              retryLabel={retryLabel}
              onRetry={retry}
              testID={DATES_RETRY_ID}
              nativeID={DATES_RETRY_ID}
              retryRef={retryRef}
            />
          )}
          {allClear && (
            <HeardAsOne
              said={t('todayScreen.nothingNeedsYou')}
              style={styles.clear}
              testID="event.needsYou.nothing"
            >
              <View style={styles.tick}>
                <Glyph name="tick" size={22} ink={tokens.colorAccentText} weight={2.6} />
              </View>
              <Text size={16} weight="semibold" style={styles.fill}>
                {t('todayScreen.nothingNeedsYou')}
              </Text>
            </HeardAsOne>
          )}
          {rows.map((need, index) => {
            const last = index === rows.length - 1;
            const label = t('todayScreen.needRowHere', { title: need.title, due: need.due });

            const open =
              need.opens === 'seating'
                ? { onPress: onOpenSeating, testID: 'event.needsYou.shareTables' }
                : need.opens === 'kitchen' && onOpenKitchen != null
                  ? { onPress: onOpenKitchen, testID: 'event.needsYou.kitchen', ref: kitchenRef }
                  : null;

            return open != null ? (
              <OpenRow
                key={need.key}
                glyph={need.opens === 'seating' ? 'seating' : 'menu'}
                title={need.title}
                line={need.due}
                late={need.late}
                label={label}
                last={last}
                {...open}
              />
            ) : (
              <Row key={need.key} need={need} label={label} last={last} />
            );
          })}
        </RetryFocus>
      </Panel>
    </View>
  );
}

function Row({ need, last, label }: { need: EventNeed; last: boolean; label: string }) {
  return (
    <HeardAsOne
      said={label}
      style={[styles.row, !last && styles.ruled]}
      testID="event.needsYou.row"
    >
      <Text size={16} weight="semibold">
        {need.title}
      </Text>
      <Due words={need.due} late={need.late} />
    </HeardAsOne>
  );
}

function Due({ words, late }: { words: string; late: boolean }) {
  return (
    <View style={styles.due}>
      {late && <Glyph name="clock" size={13} ink={tokens.colorBroken} weight={2.4} />}
      <Text
        size={14}
        weight={late ? 'semibold' : 'medium'}
        style={late ? styles.late : styles.secondary}
      >
        {words}
      </Text>
    </View>
  );
}

/** A row that opens its area: Messages, Share tables (sc-209020) and the kitchen's (sc-209019). */
function OpenRow({
  glyph,
  title,
  line,
  late = false,
  label,
  last,
  onPress,
  ref,
  testID,
}: {
  glyph: GlyphName;
  title: string;
  line: string;
  late?: boolean;
  label: string;
  last: boolean;
  onPress: () => void;
  ref?: Ref<ViewInstance> | undefined;
  testID: string;
}) {
  return (
    <Pressable
      ref={ref}
      style={({ pressed }) => [
        styles.row,
        styles.entry,
        !last && styles.ruled,
        pressed && styles.pressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      nativeID={`${OPENS_PREFIX}${testID}`}
      testID={testID}
    >
      <View style={styles.tick}>
        <Glyph name={glyph} size={20} ink={tokens.colorAccentText} weight={2.2} />
      </View>
      <View style={styles.fill}>
        <Text size={16} weight="semibold">
          {title}
        </Text>
        <Due words={line} late={late} />
      </View>
      <Glyph name="chevron" size={16} ink={tokens.colorInkSecondary} weight={2.4} />
    </Pressable>
  );
}

function Loading({
  words,
  testID,
  ruled = false,
}: {
  words: string;
  testID: string;
  ruled?: boolean;
}) {
  return (
    <HeardAsOne said={words} style={[styles.line, ruled && styles.ruled]} testID={testID}>
      <Text size={15} weight="medium" style={styles.secondary}>
        {words}
      </Text>
    </HeardAsOne>
  );
}

function Failed({
  words,
  retryLabel,
  onRetry,
  testID,
  nativeID,
  retryRef,
  ruled = false,
}: {
  words: string;
  retryLabel: string;
  onRetry: () => void;
  testID: string;
  nativeID?: string;
  retryRef?: Ref<ViewInstance>;
  ruled?: boolean;
}) {
  return (
    <View style={[styles.line, ruled && styles.ruled]}>
      <HeardAsOne said={words}>
        <Text size={15} weight="medium">
          {words}
        </Text>
      </HeardAsOne>
      <TextAction
        label={retryLabel}
        onPress={onRetry}
        testID={testID}
        nativeID={nativeID}
        ref={retryRef}
      />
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
