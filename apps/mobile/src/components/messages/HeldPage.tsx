import type { HeldMessage } from '@soirely/api-client';
import {
  askPress,
  heldListLine,
  heldSentLines,
  type HeldCounts,
  initials,
  type OwnerAsk,
} from '@soirely/domain';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { MessageGlyph } from '../MessageMarks.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Avatar } from '../SettingsParts.tsx';
import { TextAction } from '../Summary.tsx';
import { Text, type TextHandle } from '../Text.tsx';
import { AutomaticTile } from './AutomaticCard.tsx';

/** Waiting for credits opened (sc-3932), in the order held, which is the order it is tried. The app sells nothing (sc-3948), so billing.manage reads that credits are added on the web. */
export function HeldPage({
  event,
  held,
  billing,
  phone,
  headRef,
  titleOf,
}: {
  event: { id: string; organisationId: string };
  held: readonly HeldMessage[];
  billing: boolean;
  phone: boolean;
  headRef: RefObject<TextHandle | null>;
  titleOf: (one: HeldMessage) => string;
}) {
  const { t } = useTranslation();
  const channel = (one: HeldMessage) =>
    t(one.channel === 'sms' ? 'eventMessages.sms' : 'eventMessages.whatsApp');

  return (
    <View style={styles.page} testID="messages.held">
      <View style={styles.head}>
        <AutomaticTile eventId={event.id} />
        <View style={styles.grow}>
          <Text ref={headRef} size={phone ? 26 : 18} weight="bold" accessibilityRole="header">
            {t('eventMessages.held.waitingForCredits')}
          </Text>
          <Text size={14} weight="medium" style={styles.secondary}>
            {heldListLine(held, t)}
          </Text>
        </View>
      </View>
      <Text size={14} weight="medium" style={styles.secondary}>
        {t('eventMessages.held.inOrder')}
      </Text>
      {billing ? (
        <Text size={14} weight="medium" style={styles.secondary} testID="messages.held.notInApp">
          {t('eventMessages.creditsNotInApp')}
        </Text>
      ) : (
        <AskOwner event={event} />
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

function AskOwner({ event }: { event: { id: string; organisationId: string } }) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<OwnerAsk>({ now: 'ready' });
  const [press] = useState(() => askPress(setAsk));
  const sentRef = useRef<ViewInstance>(null);

  useEffect(() => {
    if (ask.now === 'sent') moveScreenReaderFocus(sentRef.current);
  }, [ask.now]);

  if (ask.now === 'sent') {
    const sent = t('eventMessages.ownersSent', { count: ask.owners });

    return (
      <View ref={sentRef} accessible accessibilityLabel={sent} testID="messages.held.askSent">
        <ReadOut words={sent} style={styles.row}>
          <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />
          <Text size={14} weight="medium" accessible={false} style={styles.grow}>
            {sent}
          </Text>
        </ReadOut>
      </View>
    );
  }

  return (
    <View style={styles.ask}>
      <TextAction
        label={t('eventMessages.askOwner')}
        off={ask.now === 'sending'}
        onPress={() => press(() => api.askOwnersForCredits(event.organisationId, event.id))}
        testID="messages.held.askOwner"
      />
      {ask.now === 'notSent' && (
        <ReadOut
          words={t('eventMessages.askNotSent')}
          interrupts
          accessibilityRole="alert"
          style={styles.row}
          testID="messages.held.askFailed"
        >
          <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.3} />
          <Text size={14} weight="semibold" style={[styles.grow, styles.broken]}>
            {t('eventMessages.askNotSent')}
          </Text>
        </ReadOut>
      )}
    </View>
  );
}

/** The held mark, as the board and the web draw it: the amber clock, never the half circle of a message still going. */
function HeldMark({ side }: { side: number }) {
  return <MessageGlyph name="clock" size={side} ink={tokens.colorAttentionText} weight={2.4} />;
}

/** The sender's line under a send that held paid messages, one line a channel (At 0 credits, first bullet). */
export function HeldSentLine({ counts }: { counts: HeldCounts }) {
  const { t } = useTranslation();
  const lines = heldSentLines(counts, t);

  if (lines.length === 0) return null;

  return (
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
}

const styles = StyleSheet.create({
  page: { gap: tokens.spaceMd, paddingVertical: tokens.spaceMd },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceMd },
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBroken },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  ask: { alignItems: 'flex-start', gap: tokens.spaceXxs },
  list: { gap: tokens.spaceSm },
  person: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceMd, minHeight: 44 },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexWrap: 'wrap' },
  lineText: { color: tokens.colorInkSecondary, flexShrink: 1 },
});
