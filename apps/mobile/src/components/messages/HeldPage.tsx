import type { HeldMessage } from '@soirely/api-client';
import { heldListLine, heldSentLines, type HeldCounts, initials } from '@soirely/domain';
import type { ReactNode, Ref, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { tokens } from '../../theme/tokens.ts';
import { MessageGlyph } from '../MessageMarks.tsx';
import { Avatar } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { AutomaticTile } from './AutomaticCard.tsx';
import { AskOwner } from './WaysPast.tsx';

/** Waiting for credits opened (sc-3932), in the order held, which is the order it is tried. The app sells nothing (sc-3948), so billing.manage reads that credits are added on the web. Opened from a sent message, it stays when the queue is empty and says so (sc-203693). */
export function HeldPage({
  event,
  held,
  billing,
  pushed,
  headRef,
  titleOf,
  back,
}: {
  event: { id: string; organisationId: string };
  held: readonly HeldMessage[];
  billing: boolean;
  pushed: boolean;
  headRef: RefObject<TextHandle | null>;
  titleOf: (one: HeldMessage) => string;
  /** The way back to the message it was opened from, in the pane; pushed, the frame has it. */
  back?: ReactNode;
}) {
  const { t } = useTranslation();
  const waiting = held.length > 0;
  const channel = (one: HeldMessage) =>
    t(one.channel === 'sms' ? 'eventMessages.sms' : 'eventMessages.whatsApp');

  return (
    <View style={styles.page} testID="messages.held">
      {back}
      <View style={styles.head}>
        <AutomaticTile eventId={event.id} side={44} />
        <View style={styles.grow}>
          <Text ref={headRef} size={pushed ? 26 : 18} weight="bold" accessibilityRole="header">
            {t('eventMessages.held.waitingForCredits')}
          </Text>
          {waiting && (
            <Text size={14} weight="medium" style={styles.secondary}>
              {heldListLine(held, t)}
            </Text>
          )}
        </View>
      </View>
      {waiting ? (
        <Text size={14} weight="medium" style={styles.secondary}>
          {t('eventMessages.held.inOrder')}
        </Text>
      ) : (
        <Text size={15} weight="medium" testID="messages.held.empty">
          {t('eventMessages.held.empty')}
        </Text>
      )}
      {!waiting ? null : billing ? (
        <Text size={14} weight="medium" style={styles.secondary} testID="messages.held.notInApp">
          {t('eventMessages.creditsNotInApp')}
        </Text>
      ) : (
        <View style={styles.ask}>
          <AskOwner event={event} testID="messages.held" />
        </View>
      )}
      <View style={styles.list} accessibilityRole="list">
        {held.map((one) => {
          const name = one.guestName ?? '';
          const title = titleOf(one);
          const letters = initials(name);

          return (
            <View
              key={one.id}
              style={styles.person}
              accessible
              accessibilityLabel={[name, channel(one), title].filter(Boolean).join(', ')}
              testID={`messages.held.${one.id}`}
            >
              <Avatar initials={letters} side={40} tone={0} />
              <View style={styles.grow}>
                <Text size={15} weight="semibold" accessible={false}>
                  {name}
                </Text>
                <View style={styles.line}>
                  <HeldMark side={14} />
                  <Text size={13.5} weight="semibold" accessible={false} style={styles.lineText}>
                    {channel(one)}
                  </Text>
                  {title !== '' && (
                    <Text size={13.5} weight="medium" accessible={false} style={styles.lineText}>
                      {`· ${title}`}
                    </Text>
                  )}
                </View>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** The held mark, as the board and the web draw it: the amber clock, never the half circle of a message still going. */
function HeldMark({ side }: { side: number }) {
  return <MessageGlyph name="clock" size={side} ink={tokens.colorAttentionText} weight={2.4} />;
}

/** The sender's line under a send that held paid messages, one line a channel (At 0 credits, first bullet). */
export function HeldSentLine({
  counts,
  queueRef,
  onQueue = null,
  wide = false,
}: {
  counts: HeldCounts;
  queueRef?: Ref<ViewInstance> | undefined;
  /** The one way to the event's queue, however many channels wait (sc-203693). */
  onQueue?: (() => void) | null;
  wide?: boolean;
}) {
  const { t } = useTranslation();
  const lines = heldSentLines(counts, t);

  if (lines.length === 0) return null;

  const waiting = (
    <View style={styles.ask} testID="messages.held.sentLine">
      {lines.map((line) => (
        <View key={line} style={styles.row}>
          <HeldMark side={15} />
          <Text size={14} weight="medium" style={styles.grow}>
            {line}
          </Text>
        </View>
      ))}
    </View>
  );
  if (onQueue == null) return waiting;

  return (
    <View style={wide ? styles.beside : null}>
      {wide ? <View style={styles.grow}>{waiting}</View> : waiting}
      <View style={wide ? null : styles.under}>
        <TextAction
          ref={queueRef}
          label={t('eventMessages.held.waitingForCredits')}
          after="chevron"
          wraps
          onPress={onQueue}
          testID="messages.held.open"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: tokens.spaceMd, paddingVertical: tokens.spaceMd },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  ask: { alignItems: 'flex-start', gap: tokens.spaceXxs },
  beside: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceLg },
  under: { alignItems: 'flex-start', paddingLeft: 15 + tokens.spaceXs },
  list: { gap: tokens.spaceSm },
  person: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd, minHeight: 44 },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexWrap: 'wrap' },
  lineText: { color: tokens.colorInkSecondary, flexShrink: 1 },
});
