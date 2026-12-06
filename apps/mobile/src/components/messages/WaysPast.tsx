import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { askPress, type OwnerAsk, sendWithoutOf } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../Summary.tsx';
import { Text } from '../Text.tsx';

/** The ways past too few credits, under the wait lines (sc-114844): the one Send without, then the line saying credits are not added in the app for whoever holds billing.manage, or Ask an owner. */
export function WaysPast({
  check,
  channels,
  event,
  billing,
  onWithout,
  busy = false,
}: {
  check: Pick<GuestMessageCheck, 'textsHeld' | 'whatsAppHeld'>;
  channels: readonly GuestMessageChannel[];
  event: { id: string; organisationId: string };
  billing: boolean;
  onWithout: (without: GuestMessageChannel[]) => void;
  /** Held with Send while the figures for a tick are counted. */
  busy?: boolean | undefined;
}) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<OwnerAsk>({ now: 'ready' });
  const [press] = useState(() => askPress(setAsk));
  const sentRef = useRef<ViewInstance>(null);

  useEffect(() => {
    if (ask.now === 'sent') moveScreenReaderFocus(sentRef.current);
  }, [ask.now]);

  const held =
    (channels.includes('whatsapp') ? check.whatsAppHeld : 0) +
    (channels.includes('sms') ? check.textsHeld : 0);

  if (held === 0) return null;

  const way = sendWithoutOf(check, channels);
  const asks = !billing && ask.now !== 'sent';
  const sent = ask.now === 'sent' ? t('eventMessages.ownersSent', { count: ask.owners }) : null;

  return (
    <View style={styles.block}>
      {(way != null || asks) && (
        <View style={styles.ways}>
          {way != null && (
            <Pill
              label={t(`eventMessages.${way.key}`)}
              kind="secondary"
              height={tokens.sizeHit}
              full={false}
              busy={busy}
              onPress={() => onWithout(way.without)}
              testID="messages.check.without"
            />
          )}
          {asks && (
            <TextAction
              label={t('eventMessages.askOwner')}
              off={ask.now === 'sending'}
              onPress={() => press(() => api.askOwnersForCredits(event.organisationId, event.id))}
              testID="messages.check.askOwner"
            />
          )}
        </View>
      )}
      {billing && (
        <Text size={13.5} weight="medium" style={[styles.secondary, styles.line]}>
          {t('eventMessages.creditsNotInApp')}
        </Text>
      )}
      {sent != null && (
        <View ref={sentRef} accessible accessibilityLabel={sent} testID="messages.check.askSent">
          <ReadOut words={sent} style={styles.row}>
            <View style={styles.markTop}>
              <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />
            </View>
            <Text size={13.5} weight="medium" accessible={false} style={[styles.grow, styles.line]}>
              {sent}
            </Text>
          </ReadOut>
        </View>
      )}
      {!billing && ask.now === 'notSent' && (
        <ReadOut
          words={t('eventMessages.askNotSent')}
          interrupts
          accessibilityRole="alert"
          style={styles.row}
          testID="messages.check.askFailed"
        >
          <View style={styles.markTop}>
            <Glyph name="alert" size={15} ink={tokens.colorBroken} weight={2.3} />
          </View>
          <Text size={13.5} weight="semibold" style={[styles.grow, styles.line, styles.broken]}>
            {t('eventMessages.askNotSent')}
          </Text>
        </ReadOut>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: tokens.spaceXs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  markTop: { paddingTop: 1 },
  grow: { flex: 1, minWidth: 0 },
  line: { lineHeight: 13.5 * 1.4 },
  secondary: { color: tokens.colorInkSecondary },
  broken: { color: tokens.colorBroken },
  ways: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 18,
    rowGap: tokens.spaceXs,
  },
});
