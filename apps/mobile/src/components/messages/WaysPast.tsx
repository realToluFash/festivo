import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { askPress, type OwnerAsk, sendWithoutOf } from '@soirely/domain';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { AskNotSentLine } from '../AskNotSentLine.tsx';
import { QuietButton, SecondaryButton } from '../Buttons.tsx';
import { tokens } from '../../theme/tokens.ts';
import { Glyph } from '../Glyph.tsx';
import { ReadOut } from '../ReadOut.tsx';
import { moveScreenReaderFocus } from '../screenReaderFocus.ts';
import { Pill } from '../SettingsParts.tsx';
import { TextAction } from '../SummaryRows.tsx';
import { Text } from '../Text.tsx';

/** The ways past too few credits, under the wait lines (sc-114844): the one Send without, then the line saying credits are not added in the app for whoever holds billing.manage, or Ask an owner. Without onWithout there is no Send without: the resend's own ticks leave a channel out (sc-3966). */
export function WaysPast({
  check,
  channels,
  event,
  billing,
  onWithout,
  busy = false,
  off = false,
}: {
  check: Pick<GuestMessageCheck, 'textsHeld' | 'whatsAppHeld'>;
  channels: readonly GuestMessageChannel[];
  event: { id: string; organisationId: string };
  billing: boolean;
  onWithout?: ((without: GuestMessageChannel[]) => void) | undefined;
  /** Held with Send while the figures for a tick are counted. */
  busy?: boolean | undefined;
  /** Greyed with Send while Soirely answers it (sc-134695). */
  off?: boolean;
}) {
  const { t } = useTranslation();
  const held =
    (channels.includes('whatsapp') ? check.whatsAppHeld : 0) +
    (channels.includes('sms') ? check.textsHeld : 0);

  if (held === 0) return null;

  const way = onWithout == null ? null : sendWithoutOf(check, channels);
  const without = way != null && (
    <Pill
      label={t(`eventMessages.${way.key}`)}
      kind={off ? 'off' : 'secondary'}
      height={tokens.sizeHit}
      full={false}
      busy={busy}
      onPress={() => onWithout?.(way.without)}
      testID="messages.check.without"
    />
  );

  return (
    <View style={styles.block}>
      {billing ? (
        <>
          {without && <View style={styles.ways}>{without}</View>}
          <Text size={13.5} weight="medium" accessible style={[styles.secondary, styles.line]}>
            {t('eventMessages.creditsNotInApp')}
          </Text>
        </>
      ) : (
        <AskOwner event={event} lead={without} testID="messages.check" />
      )}
    </View>
  );
}

export function useAskOwner(event: { id: string; organisationId: string }) {
  const [ask, setAsk] = useState<OwnerAsk>({ now: 'ready' });
  const [press] = useState(() => askPress(setAsk));
  const sentRef = useRef<ViewInstance>(null);

  useEffect(() => {
    if (ask.now === 'sent') moveScreenReaderFocus(sentRef.current);
  }, [ask]);

  return {
    ask,
    sentRef,
    onPress: () => press(() => api.askOwnersForCredits(event.organisationId, event.id)),
  };
}

export function AskOwner({
  event,
  ...props
}: AskOwnerProps & { event: { id: string; organisationId: string } }) {
  const ownerAsk = useAskOwner(event);
  return <AskOwnerAction {...props} ownerAsk={ownerAsk} />;
}

type AskOwnerProps = {
  lead?: ReactNode;
  /** The reminder card draws it as a secondary button (sc-96965). */
  pill?: boolean | 'growing';
  /** The staff link's check stretches it across the credits inset, its label centred (sc-77904). */
  quiet?: boolean;
  testID: string;
};

export function AskOwnerAction({
  ownerAsk: { ask, sentRef, onPress },
  lead,
  pill = false,
  quiet = false,
  testID,
}: AskOwnerProps & { ownerAsk: ReturnType<typeof useAskOwner> }) {
  const { t } = useTranslation();
  const sent = ask.now === 'sent' ? t('eventMessages.ownersSent', { count: ask.owners }) : null;

  return (
    <>
      {quiet && sent == null && (
        <QuietButton
          label={t('eventMessages.askOwner')}
          off={ask.now === 'sending'}
          onPress={onPress}
          testID={`${testID}.askOwner`}
        />
      )}
      {!quiet && (Boolean(lead) || sent == null) && (
        <View style={styles.ways}>
          {lead}
          {sent == null &&
            (pill === 'growing' ? (
              <Pill
                label={t('eventMessages.askOwner')}
                kind="secondary"
                busy={ask.now === 'sending'}
                full={false}
                grows
                height={tokens.sizeHit}
                onPress={onPress}
                testID={`${testID}.askOwner`}
              />
            ) : pill ? (
              <SecondaryButton
                label={t('eventMessages.askOwner')}
                off={ask.now === 'sending'}
                onPress={onPress}
                testID={`${testID}.askOwner`}
              />
            ) : (
              <TextAction
                label={t('eventMessages.askOwner')}
                checking={ask.now === 'sending' ? t('eventMessages.sending') : null}
                onPress={onPress}
                testID={`${testID}.askOwner`}
              />
            ))}
        </View>
      )}
      {sent != null && (
        <View ref={sentRef} accessible accessibilityLabel={sent} testID={`${testID}.askSent`}>
          <ReadOut words={sent} style={styles.row}>
            <View style={styles.markTop}>
              <Glyph name="tick" size={15} ink={tokens.colorAccentText} weight={2.8} />
            </View>
            <Text size={13.5} weight="medium" accessible={false} style={[styles.fits, styles.line]}>
              {sent}
            </Text>
          </ReadOut>
        </View>
      )}
      {ask.now === 'notSent' && (
        <AskNotSentLine ask={ask} namespace="eventMessages" testID={`${testID}.askFailed`} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  block: { gap: tokens.spaceXs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.spaceXs },
  markTop: { paddingTop: 1 },
  fits: { flexShrink: 1, minWidth: 0 },
  line: { lineHeight: 13.5 * 1.4 },
  secondary: { color: tokens.colorInkSecondary },
  ways: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 18,
    rowGap: tokens.spaceXs,
  },
});
