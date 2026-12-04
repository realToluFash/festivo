import type { AutomaticSendDetails, GuestMessageDelivery } from '@soirely/api-client';
import {
  DELIVERY_STATE_KEY,
  RECEIPT_GROUP_KEY,
  type ReceiptGroup,
  initials,
  legendOrder,
  numberFormat,
  receiptGroupOf,
  receiptGroups,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { currentLocale } from '../../i18n/index.ts';
import { MARKS, providerWords, reasonWords } from '../../kit/guestMessages.ts';
import { tokens } from '../../theme/tokens.ts';
import { DeliveryMark, type MarkKey } from '../MessageMarks.tsx';
import { Avatar } from '../SettingsParts.tsx';
import { Text } from '../Text.tsx';
import { ReachBar } from './Thread.tsx';

const RECEIPT_MARK: Record<ReceiptGroup, MarkKey> = {
  inProgress: 'sending',
  bounced: 'bounced',
  failed: 'bounced',
  notSent: 'notsent',
  optedOut: 'optout',
  cant: 'none',
  reached: 'delivered',
};

export function sentTitle(t: TFunction): string {
  return t('eventMessages.automatic.sentTitle', { name: t('eventMessages.automatic.reminders') });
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

/** A day's Reminders to answer, opened (sc-3974): the line saying what it was, then its receipt once the deliveries load, quiet shapes until then, every guest by name within their group. */
export function AutomaticSent({
  send,
  failed,
}: {
  send: AutomaticSendDetails | null;
  failed: ReactNode | null;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.body} testID="messages.autoSent">
      <Text size={15} weight="medium" style={styles.secondary}>
        {t('eventMessages.automatic.sentWhat')}
      </Text>
      {failed ?? (send == null ? <Shapes /> : <Receipt send={send} />)}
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

function Receipt({ send }: { send: AutomaticSendDetails }) {
  const { t } = useTranslation();
  const of = send.deliveries.length;
  const sum = t('eventMessages.reached', { count: send.reached, total: of });
  const groups = receiptGroups(send.deliveries);
  const count = numberFormat(currentLocale());

  return (
    <>
      <Text size={20} weight="bold" accessibilityRole="header">
        {sum}
      </Text>
      <ReachBar
        parts={legendOrder(groups).map(({ group, deliveries }) => ({
          key: group,
          mark: RECEIPT_MARK[group],
          count: deliveries.length,
        }))}
        of={of}
        height={10}
      />
      <View style={styles.legend}>
        {legendOrder(groups).map(({ group, deliveries }) => (
          <View key={group} style={styles.legendItem}>
            <DeliveryMark mark={RECEIPT_MARK[group]} side={14} />
            <Text size={13.5} weight="medium" style={styles.secondary}>
              {`${count.format(deliveries.length)} ${t(`eventMessages.receipt.${RECEIPT_GROUP_KEY[group]}`)}`}
            </Text>
          </View>
        ))}
      </View>
      {groups.map(({ group, deliveries }) => (
        <View key={group} style={styles.group}>
          <Text size={14} weight="bold" accessibilityRole="header">
            {`${t(`eventMessages.receipt.${RECEIPT_GROUP_KEY[group]}`)} · ${count.format(deliveries.length)}`}
          </Text>
          {deliveries.map((delivery) => (
            <SentTo key={delivery.guestId} delivery={delivery} />
          ))}
        </View>
      ))}
    </>
  );
}

function SentTo({ delivery }: { delivery: GuestMessageDelivery }) {
  const { t } = useTranslation();
  const name = delivery.name ?? '';
  const line = lineOf(t, delivery);
  const letters = initials(name);

  return (
    <View style={styles.person} accessible accessibilityLabel={`${name}, ${line}`}>
      <Avatar initials={letters} side={40} tone={0} />
      <View style={styles.grow}>
        <Text size={15} weight="semibold" accessible={false}>
          {name}
        </Text>
        <View style={styles.line}>
          <DeliveryMark
            mark={
              delivery.state === 'not_sent'
                ? RECEIPT_MARK[receiptGroupOf(delivery)]
                : MARKS[delivery.state]
            }
            side={14}
          />
          <Text size={13.5} weight="medium" accessible={false} style={styles.lineText}>
            {line}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** The channel, then the state and why, or when it reached them; a guest with no address has only that. */
function lineOf(t: TFunction, delivery: GuestMessageDelivery): string {
  const time = (at: string) =>
    new Intl.DateTimeFormat(currentLocale(), {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(at));
  const why =
    delivery.state === 'not_sent'
      ? reasonWords(t, delivery.reason)
      : (providerWords(t, delivery.state, delivery.code) ??
        (delivery.at == null || delivery.state === 'queued' ? null : time(delivery.at)));
  const words =
    delivery.state === 'not_sent' && delivery.reason === 'no_address'
      ? [why]
      : [t(`eventMessages.${DELIVERY_STATE_KEY[delivery.state]}`), why];

  return [t('eventMessages.email'), ...words]
    .filter((word): word is string => word != null && word !== '')
    .join(' · ');
}

const styles = StyleSheet.create({
  body: { gap: tokens.spaceMd, paddingVertical: tokens.spaceMd },
  secondary: { color: tokens.colorInkSecondary },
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
  bone: { borderRadius: tokens.radiusPill, backgroundColor: tokens.colorInset },
  boneSum: { width: '40%', height: 24 },
  boneBar: { width: '100%', height: 12 },
  boneAvatar: { width: 40, height: 40 },
  boneLine: { width: '55%', height: 14 },
});
