import type {
  AutomaticSendDetails,
  AutomaticSendRow,
  GuestMessageChannel,
  GuestMessageDelivery,
} from '@soirely/api-client';
import {
  DELIVERY_STATE_KEY,
  RECEIPT_GROUP_KEY,
  type ReceiptGroup,
  initials,
  legendOrder,
  listFormat,
  notSentOnKey,
  numberFormat,
  receiptGroupOf,
  receiptGroups,
  smsFailed,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { currentLocale } from '../../i18n/index.ts';
import { MARKS, providerWords, smsFailureWords } from '../../kit/guestMessages.ts';
import { tokens } from '../../theme/tokens.ts';
import { DeliveryMark, type MarkKey } from '../MessageMarks.tsx';
import { Avatar } from '../SettingsParts.tsx';
import { Text } from '../Text.tsx';
import { ReachBar } from './Thread.tsx';

const RECEIPT_MARK: Record<ReceiptGroup, MarkKey> = {
  inProgress: 'sending',
  held: 'sending',
  bounced: 'bounced',
  failed: 'bounced',
  notSent: 'notsent',
  optedOut: 'optout',
  cant: 'none',
  reached: 'delivered',
};

const CHANNEL_KEY = { email: 'email', sms: 'sms', whatsapp: 'whatsApp' } as const;

/** 09:00, when a text waiting out the guest's night goes. */
const MORNING = '2000-01-01T09:00:00Z';

/** "Email and SMS", the channels an automatic send went by, as a manual send's head names them (sc-112821). */
export function sentChannels(t: TFunction, channels: readonly GuestMessageChannel[]): string {
  return listFormat(currentLocale(), { type: 'conjunction' }).format(
    channels.map((channel) => t(`eventMessages.${CHANNEL_KEY[channel]}`)),
  );
}

export function automaticName(name: AutomaticSendRow['name'], t: TFunction): string {
  return t(
    name === 'beforeYouCome'
      ? 'eventMessages.automatic.before'
      : 'eventMessages.automatic.reminders',
  );
}

export function sentTitle(t: TFunction, name: AutomaticSendRow['name'] = 'reminders'): string {
  return t('eventMessages.automatic.sentTitle', { name: automaticName(name, t) });
}

/** When an automatic send went, in the event's own time, as its time on the card is. */
export function sentWhen(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(at));
}

/** A day's Reminders to answer (sc-3974) or Before you come (sc-4329), opened: the line saying what it was, then its receipt once the deliveries load, quiet shapes until then, every guest by name within their group. */
export function AutomaticSent({
  name,
  send,
  timeZone,
  failed,
}: {
  name: AutomaticSendRow['name'];
  send: AutomaticSendDetails | null;
  timeZone: string;
  failed: ReactNode | null;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.body} testID="messages.autoSent">
      <Text size={15} weight="medium" style={styles.secondary}>
        {t(
          name === 'beforeYouCome'
            ? 'eventMessages.automatic.beforeWhen'
            : 'eventMessages.automatic.sentWhat',
        )}
      </Text>
      {failed == null && send != null && name === 'beforeYouCome' && (
        <BeforeInset deliveries={send.deliveries} />
      )}
      {failed ??
        (send == null ? (
          <Shapes />
        ) : (
          <Receipt send={send} timeZone={timeZone} before={name === 'beforeYouCome'} />
        ))}
    </View>
  );
}

function Shapes() {
  return (
    <View
      style={styles.body}
      testID="messages.autoSent.loading"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.bone, styles.boneSum]} />
      <View style={[styles.bone, styles.boneBar]} />
      {[0, 1, 2, 3].map((index) => (
        <View key={index} style={styles.person}>
          <View style={[styles.bone, styles.boneAvatar]} />
          <View style={[styles.bone, styles.boneLine]} />
        </View>
      ))}
    </View>
  );
}

function Receipt({
  send,
  timeZone,
  before,
}: {
  send: AutomaticSendDetails;
  timeZone: string;
  before: boolean;
}) {
  const { t } = useTranslation();
  const groups = receiptGroups(send.deliveries);
  const of = groups.reduce((sum, one) => sum + one.guests.length, 0);
  const sum = [
    t('eventMessages.reached', { count: send.reached, total: of }),
    ...(send.noEmail ? [t('eventMessages.withNoEmail', { count: send.noEmail })] : []),
  ].join(' · ');
  const count = numberFormat(currentLocale());

  return (
    <>
      <Text size={20} weight="bold" accessibilityRole="header">
        {sum}
      </Text>
      <ReachBar
        parts={legendOrder(groups).map(({ group, guests }) => ({
          key: group,
          mark: RECEIPT_MARK[group],
          count: guests.length,
        }))}
        of={of}
        height={10}
      />
      <View style={styles.legend}>
        {legendOrder(groups).map(({ group, guests }) => (
          <View
            key={group}
            style={styles.legendItem}
            accessible
            accessibilityLabel={`${count.format(guests.length)} ${t(`eventMessages.receipt.${RECEIPT_GROUP_KEY[group]}`)}`}
          >
            <DeliveryMark mark={RECEIPT_MARK[group]} side={14} />
            <Text size={13.5} weight="semibold" accessible={false} style={styles.figures}>
              {count.format(guests.length)}
            </Text>
            <Text size={13.5} weight="medium" accessible={false} style={styles.secondary}>
              {t(`eventMessages.receipt.${RECEIPT_GROUP_KEY[group]}`)}
            </Text>
          </View>
        ))}
      </View>
      {groups.map(({ group, guests }) => (
        <View key={group} style={styles.group}>
          <Text size={14} weight="bold" accessibilityRole="header">
            {`${t(`eventMessages.receipt.${RECEIPT_GROUP_KEY[group]}`)} · ${count.format(guests.length)}`}
          </Text>
          {guests.map((lines) => (
            <SentTo
              key={lines[0]?.guestId}
              lines={before ? beforeLines(lines) : lines}
              timeZone={timeZone}
              before={before}
            />
          ))}
        </View>
      ))}
    </>
  );
}

/** One guest: a line for each way the send went to them, in the order it went (sc-112821). */
function SentTo({
  lines,
  timeZone,
  before,
}: {
  lines: readonly GuestMessageDelivery[];
  timeZone: string;
  before: boolean;
}) {
  const { t } = useTranslation();
  const name = lines[0]?.name ?? '';
  const own = lines.map((delivery) => (before ? beforeLineOf(t, delivery) : null));
  const words = lines.map((delivery, index) => own[index]?.word ?? lineOf(t, delivery, timeZone));
  const unders = own.map((one) => one?.under ?? null);
  const letters = initials(name);

  return (
    <View
      style={styles.person}
      accessible
      accessibilityLabel={[name, ...words.flatMap((word, index) => [word, unders[index]])]
        .filter(Boolean)
        .join(', ')}
    >
      <Avatar initials={letters} side={40} tone={0} />
      <View style={styles.grow}>
        <Text size={15} weight="semibold" accessible={false}>
          {name}
        </Text>
        {lines.map((delivery, index) => (
          <View key={delivery.channel} style={styles.line}>
            <DeliveryMark mark={markOf(delivery)} side={14} />
            <Text size={13.5} weight="medium" accessible={false} style={styles.lineText}>
              {words[index]}
            </Text>
            {unders[index] != null && (
              <Text size={13.5} weight="medium" accessible={false} style={styles.under}>
                {unders[index]}
              </Text>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

/** A text waiting for the morning or held for credits is still going; a failed one is the bounced cross, a stopped one the optout slash, as the demo draws them. */
function markOf(delivery: GuestMessageDelivery): MarkKey {
  if (smsFailed(delivery)) return 'bounced';

  return delivery.state === 'not_sent'
    ? RECEIPT_MARK[receiptGroupOf(delivery)]
    : MARKS[delivery.state];
}

/** The channel, then the state and why, or when it reached them; a guest with no address has only that; a text waiting for the morning, held for credits or too late says so as a manual text does (sc-3946). */
function lineOf(t: TFunction, delivery: GuestMessageDelivery, eventZone: string): string {
  const channel = t(`eventMessages.${CHANNEL_KEY[delivery.channel]}`);
  const time = (at: string, timeZone: string) =>
    new Intl.DateTimeFormat(currentLocale(), {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }).format(new Date(at));

  if (delivery.state === 'queued' && delivery.waitsForMorning === true)
    return [channel, t('eventMessages.waitingUntil', { time: time(MORNING, 'UTC') })].join(' · ');
  if (delivery.state === 'queued' && delivery.held === 'credits')
    return [channel, t('eventMessages.heldForCredits')].join(' · ');
  if (delivery.state === 'not_sent' && delivery.reason === 'too_late')
    return [channel, t('eventMessages.notSentTooLate')].join(' · ');
  if (smsFailed(delivery))
    return [
      channel,
      t('eventMessages.receipt.failed'),
      smsFailureWords(t, delivery.reason, delivery.code),
    ].join(' · ');

  const why =
    delivery.state === 'not_sent'
      ? t(`eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`)
      : (providerWords(t, delivery.state, delivery.code) ??
        (delivery.at == null || delivery.state === 'queued' ? null : time(delivery.at, eventZone)));
  const words =
    delivery.state === 'not_sent' && delivery.reason === 'no_address'
      ? [why]
      : [t(`eventMessages.${DELIVERY_STATE_KEY[delivery.state]}`), why];

  return [channel, ...words]
    .filter((word): word is string => word != null && word !== '')
    .join(' · ');
}

/** Before you come's own lines, as its demo draws them (sc-4329): a text held for credits or dropped at the start says why under its status, and a guest it could not email reads Not reached. */
function beforeLineOf(
  t: TFunction,
  delivery: GuestMessageDelivery,
): { word: string; under: string | null } | null {
  const channel = t(`eventMessages.${CHANNEL_KEY[delivery.channel]}`);

  if (delivery.state === 'queued' && delivery.held === 'credits')
    return {
      word: [channel, t('eventMessages.receipt.held')].join(' · '),
      under: t('eventMessages.automatic.heldNoCredits'),
    };
  if (delivery.state === 'not_sent' && delivery.reason === 'too_late')
    return {
      word: [channel, t('eventMessages.notSentTooLate')].join(' · '),
      under: t('eventMessages.automatic.tooLateNoCredits'),
    };
  if (noEmailOf(delivery))
    return {
      word: [
        t('eventMessages.automatic.notReached'),
        t(`eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`),
      ].join(' · '),
      under: null,
    };

  return null;
}

const noEmailOf = (delivery: GuestMessageDelivery): boolean =>
  delivery.channel === 'email' && delivery.state === 'not_sent' && delivery.reason === 'no_address';

/** A guest it texted reads by their texts alone; the email it had no address for shows only when nothing else went. */
function beforeLines(lines: readonly GuestMessageDelivery[]): readonly GuestMessageDelivery[] {
  const others = lines.filter((delivery) => !noEmailOf(delivery));

  return others.length > 0 ? others : lines;
}

/** Over the list while its texts wait for credits, or once they were dropped at the start; the app sells no credits (sc-3948). */
function BeforeInset({ deliveries }: { deliveries: readonly GuestMessageDelivery[] }) {
  const { t } = useTranslation();
  const held = deliveries.some((one) => one.state === 'queued' && one.held === 'credits');
  const tooLate = deliveries.some((one) => one.state === 'not_sent' && one.reason === 'too_late');

  if (!held && !tooLate) return null;

  const word = held ? t('eventMessages.receipt.held') : t('eventMessages.notSentTooLate');
  const line = held
    ? t('eventMessages.automatic.heldNoCredits')
    : t('eventMessages.automatic.tooLateNoCredits');
  const notInApp = held ? t('eventMessages.creditsNotInApp') : null;

  return (
    <View
      style={styles.inset}
      accessible
      accessibilityLabel={[word, line, notInApp].filter(Boolean).join(', ')}
      testID={`messages.autoSent.${held ? 'held' : 'tooLate'}`}
    >
      <View style={styles.insetTop}>
        <DeliveryMark mark={held ? 'sending' : 'notsent'} side={15} />
        <Text size={15} weight="bold" accessible={false}>
          {word}
        </Text>
      </View>
      <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
        {line}
      </Text>
      {notInApp != null && (
        <Text size={14} weight="medium" accessible={false} style={styles.secondary}>
          {notInApp}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: tokens.spaceMd, paddingVertical: tokens.spaceMd },
  secondary: { color: tokens.colorInkSecondary },
  figures: { fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: tokens.spaceXs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs },
  group: { gap: tokens.spaceSm, marginTop: tokens.spaceSm },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spaceMd,
    minHeight: 44,
  },
  grow: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceXs, flexWrap: 'wrap' },
  lineText: { color: tokens.colorInkSecondary, flexShrink: 1 },
  under: { color: tokens.colorInkSecondary, width: '100%', paddingLeft: 14 + tokens.spaceXs },
  inset: {
    gap: tokens.spaceXs,
    padding: tokens.spaceMd,
    borderWidth: 1,
    borderColor: tokens.colorInsetBorder,
    borderRadius: tokens.radiusInset,
    backgroundColor: tokens.colorInset,
  },
  insetTop: { flexDirection: 'row', alignItems: 'center', gap: tokens.spaceSm },
  bone: { borderRadius: tokens.radiusPill, backgroundColor: tokens.colorInset },
  boneSum: { width: '40%', height: 24 },
  boneBar: { width: '100%', height: 12 },
  boneAvatar: { width: 40, height: 40 },
  boneLine: { width: '55%', height: 14 },
});
