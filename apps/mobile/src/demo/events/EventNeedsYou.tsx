import type { Milestone } from '@soirely/domain';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Glyph } from '../../components/Glyph.tsx';
import { TextAction } from '../../components/Summary.tsx';
import { Text } from '../../components/Text.tsx';
import { Panel, SectionHead } from '../../components/TodayParts.tsx';
import { tokens } from '../../theme/tokens.ts';
import {
  type NeedRow,
  type NeedsState,
  NEEDS_WORDS as W,
  headingLabel,
  needRows,
  rowLabel,
} from './NeedsYouModel.ts';
import {
  type MessageCounts,
  type MessagesEntry,
  type MessagesLoad,
  MESSAGES_NEEDS_WORDS as MW,
  needsSummary,
} from './NeedsMessages.ts';

function Row({ need, last }: { need: NeedRow; last: boolean }) {
  return (
    <View
      style={[styles.row, !last && styles.ruled]}
      accessible
      accessibilityLabel={rowLabel(need)}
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
  last,
  onOpen,
}: {
  entry: MessagesEntry;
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
      <View style={styles.tile}>
        <Glyph name="chat" size={20} ink={tokens.colorAccentText} weight={2.2} />
      </View>
      <View style={styles.fill}>
        <Text size={16} weight="semibold">
          {MW.entry}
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
  onRetry,
  testID,
  ruled = false,
}: {
  words: string;
  onRetry: () => void;
  testID: string;
  ruled?: boolean;
}) {
  return (
    <View style={[styles.line, ruled && styles.ruled]}>
      <Text size={15} weight="medium">
        {words}
      </Text>
      <TextAction label={W.tryAgain} onPress={onRetry} testID={testID} />
    </View>
  );
}

export interface NeedsMessagesProps {
  load: MessagesLoad;
  counts: MessageCounts | null;
  acts: boolean;
  onRetry: () => void;
  onOpen: () => void;
}

/** The Overview's Needs you (sc-32801): the rows Today lists, from the event's dates, this event's only. No date row presses or has a button. sc-196652 adds the conversations the reader can act on as one Messages entry, first, which opens this event's Messages. */
export function EventNeedsYou({
  timeline,
  permissions,
  state,
  now,
  timeZone,
  locale,
  messages,
}: {
  timeline: readonly Milestone[];
  permissions: readonly string[];
  state: NeedsState | null;
  now: Date;
  timeZone: string;
  locale: string;
  messages: NeedsMessagesProps;
}) {
  const [load, setLoad] = useState<'loading' | 'failed' | 'loaded'>(
    state === 'needsYouLoading' ? 'loading' : state === 'needsYouFailed' ? 'failed' : 'loaded',
  );
  const rows = load === 'loaded' ? needRows(timeline, permissions, now, timeZone, locale) : [];
  const { entry, total, allClear, messagesLine } = needsSummary({
    rows: rows.length,
    dates: load,
    messages: messages.load,
    counts: messages.counts,
    acts: messages.acts,
  });
  const datesBelow = rows.length > 0 || load !== 'loaded' || allClear;

  return (
    <View testID="event.needsYou">
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={headingLabel(total ?? 0)}
        testID="event.needsYou.heading"
      >
        <SectionHead
          title={W.heading}
          {...(total != null && total > 0 ? { count: total } : {})}
          top={0}
        />
      </View>
      <Panel>
        {messagesLine === 'loading' && (
          <Text
            size={15}
            weight="medium"
            style={[styles.secondary, styles.line, datesBelow && styles.ruled]}
            testID="event.needsYou.messagesLoading"
          >
            {MW.loading}
          </Text>
        )}
        {messagesLine === 'failed' && (
          <Failed
            words={MW.failed}
            onRetry={messages.onRetry}
            testID="event.needsYou.messagesRetry"
            ruled={datesBelow}
          />
        )}
        {entry != null && (
          <MessagesRow
            entry={entry}
            last={!datesBelow && messagesLine !== 'refreshFailed'}
            onOpen={messages.onOpen}
          />
        )}
        {messagesLine === 'refreshFailed' && (
          <Failed
            words={MW.refreshFailed}
            onRetry={messages.onRetry}
            testID="event.needsYou.messagesRetry"
            ruled={datesBelow}
          />
        )}
        {load === 'loading' && (
          <Text size={15} weight="medium" style={[styles.secondary, styles.line]}>
            {W.loading}
          </Text>
        )}
        {load === 'failed' && (
          <Failed
            words={W.failed}
            onRetry={() => setLoad('loaded')}
            testID="event.needsYou.retry"
          />
        )}
        {allClear && (
          <View style={styles.clear} testID="event.needsYou.nothing">
            <View style={styles.tick}>
              <Glyph name="tick" size={22} ink={tokens.colorAccentText} weight={2.6} />
            </View>
            <Text size={16} weight="semibold" style={styles.fill}>
              {W.nothing}
            </Text>
          </View>
        )}
        {rows.map((need, index) => (
          <Row key={need.key} need={need} last={index === rows.length - 1} />
        ))}
      </Panel>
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
  tile: {
    width: tokens.sizeHit,
    height: tokens.sizeHit,
    borderRadius: tokens.sizeHit / 2,
    backgroundColor: tokens.colorAccentTint,
    alignItems: 'center',
    justifyContent: 'center',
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
