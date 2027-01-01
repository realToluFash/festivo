import { ApiError, type Payer, type PayerSending } from '@soirely/api-client';
import { sendingLine, sendingOf } from '@soirely/domain';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, View } from 'react-native';

import { api } from '../../api.ts';
import { heldLineKey, type SendOffer, sendGoesOut, sendOffer } from '../../kit/payerSends.ts';
import { payersWords } from '../../kit/payersView.ts';
import { tokens } from '../../theme/tokens.ts';
import { PrimaryButton, SecondaryButton } from '../Buttons.tsx';
import { useSendingWords } from '../ReadOut.tsx';
import { ShapeMark } from '../Summary.tsx';
import { Text } from '../Text.tsx';
import { AlertBox, InfoLine } from './BudgetParts.tsx';

/** Send to a payer in the app (sc-1300), one of its two writes with Mark paid: what each payer's link reads, and the press that makes or shares it. */
export interface PayerSends {
  /** Whether Send is offered: only with a connection and the figures current, never queued. */
  live: boolean;
  /** Whether Send is held by a refresh that failed rather than by no connection, as the strip above says (sc-168874). */
  notUpdated: boolean;
  timeZone: string;
  locale: string;
  /** Null for anyone who may not send a link. */
  sendingOf: (payer: Payer) => PayerSending | null;
  offer: (payer: Payer) => SendOffer;
  busy: (payer: Payer) => boolean;
  failed: (payer: Payer) => boolean;
  /** `sendingSaid` is awaited before the phone's share sheet takes the screen (sc-166076). */
  send: (payer: Payer, sendingSaid?: () => Promise<void>) => void;
}

/** Makes or shares a payer's link, then hands it to the system's share sheet with its message; a payer removed meanwhile reads the payers again. */
export function usePayerSends({
  eventId,
  eventName,
  live,
  notUpdated,
  timeZone,
  locale,
  retry,
}: {
  eventId: string;
  eventName: string;
  live: boolean;
  notUpdated: boolean;
  timeZone: string;
  locale: string;
  retry: () => void;
}): PayerSends {
  const { t } = useTranslation();
  const [sending, setSending] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [sent, setSent] = useState<
    Readonly<Record<string, { read: PayerSending; now: PayerSending }>>
  >({});

  const send = (payer: Payer, sendingSaid: () => Promise<void> = async () => {}) => {
    const read = payer.sending;
    if (!sendGoesOut(read, live, sending != null) || read == null) return;
    setSending(payer.id);
    setFailed(null);
    api.sendToPayer(eventId, payer.id).then(
      async (answer) => {
        await sendingSaid();
        setSending(null);
        setSent((was) => ({ ...was, [payer.id]: { read, now: sendingOf(answer.link) } }));
        void Share.share({
          message: `${t('eventBudget.payers.message', { event: eventName })}\n${answer.url}`,
        }).catch(() => undefined);
        retry();
      },
      (error: unknown) => {
        setSending(null);
        if (error instanceof ApiError && error.status === 404) retry();
        else setFailed(payer.id);
      },
    );
  };

  // What Send just shared holds only until the next read, which then says the same or newer.
  const shown = ({ id, sending: read }: Payer): PayerSending | null =>
    read == null ? null : sent[id]?.read === read ? sent[id].now : read;

  return {
    live,
    notUpdated,
    timeZone,
    locale,
    sendingOf: shown,
    offer: (payer) => sendOffer(shown(payer), live, sending === payer.id),
    busy: (payer) => sending === payer.id,
    failed: (payer) => failed === payer.id,
    send,
  };
}

export function SendLine({ sends, sending }: { sends: PayerSends; sending: PayerSending }) {
  const { t } = useTranslation();
  const words = sendingLine(payersWords(t), sending, sends.timeZone, sends.locale);
  if (words == null) return null;
  const kind = sending.state === 'never' ? 'ended' : sending.state === 'sent' ? 'notyet' : 'yes';

  return (
    <View style={styles.link}>
      <View style={styles.linkMark}>
        <ShapeMark kind={kind} side={14} ink={tokens.colorInkSecondary} />
      </View>
      <Text size={14} weight="medium" style={[styles.grow, styles.secondary, styles.linkText]}>
        {words}
      </Text>
    </View>
  );
}

export function SendFoot({ sends, payer }: { sends: PayerSends; payer: Payer }) {
  const { t } = useTranslation();
  const sending = sends.sendingOf(payer);
  if (sending == null) return null;

  return (
    <View style={styles.foot}>
      {sends.failed(payer) && <AlertBox text={t('eventBudget.payers.notCreated')} />}
      <SendLine sends={sends} sending={sending} />
      {sends.offer(payer) !== 'offline' ? (
        <SendButton sends={sends} payer={payer} />
      ) : (
        <HeldLine sends={sends} />
      )}
    </View>
  );
}

/** The phone's payer page, under its figures: the link's state, and why Send is not offered while the figures are not current. */
export function SendState({ sends, payer }: { sends: PayerSends; payer: Payer }) {
  const { t } = useTranslation();
  const sending = sends.sendingOf(payer);
  if (sending == null) return null;

  return (
    <>
      {sends.failed(payer) && <AlertBox text={t('eventBudget.payers.notCreated')} />}
      <SendLine sends={sends} sending={sending} />
      {sends.offer(payer) === 'offline' && <HeldLine sends={sends} />}
    </>
  );
}

function HeldLine({ sends }: { sends: PayerSends }) {
  const { t } = useTranslation();

  return <InfoLine text={t(heldLineKey(sends.notUpdated))} />;
}

/** The phone's bottom action on a payer's page, above the tab bar: the first send is the page's one primary, Send again secondary; a long name wraps in full. */
export function SendBar({ sends, payer }: { sends: PayerSends; payer: Payer }) {
  const offer = sends.offer(payer);
  if (offer === 'none' || offer === 'offline') return null;

  return <SendButton sends={sends} payer={payer} stacked />;
}

function SendButton({
  sends,
  payer,
  stacked = false,
}: {
  sends: PayerSends;
  payer: Payer;
  stacked?: boolean;
}) {
  const { t } = useTranslation();
  const busy = sends.busy(payer);
  const sendingSaid = useSendingWords(
    busy && sends.offer(payer) === 'first' ? t('eventBudget.payers.sending') : undefined,
  );
  const testID = `budget.send.${payer.id}`;

  if (sends.offer(payer) === 'first') {
    return (
      <PrimaryButton
        label={t('eventBudget.payers.sendTo', { name: payer.name })}
        busyLabel={t('eventBudget.payers.sending')}
        busy={busy}
        onPress={() => sends.send(payer, sendingSaid)}
        testID={testID}
      />
    );
  }

  return (
    <SecondaryButton
      label={t('eventBudget.payers.sendAgain')}
      stacked={stacked}
      onPress={() => sends.send(payer)}
      accessibilityLabel={t('eventBudget.payers.sendAgainTo', { name: payer.name })}
      testID={testID}
    />
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  secondary: { color: tokens.colorInkSecondary },
  link: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  linkMark: { marginTop: 3 },
  linkText: { lineHeight: 14 * 1.45 },
  foot: {
    gap: tokens.spaceMd,
    paddingTop: tokens.spaceMd,
    borderTopWidth: 1,
    borderTopColor: tokens.colorBorder,
  },
});
