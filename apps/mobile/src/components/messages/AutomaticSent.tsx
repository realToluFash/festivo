import type {
  OrganisationEvent,
  AutomaticSendDetails,
  AutomaticSendRow,
  GuestMessageChannel,
  GuestMessageDelivery,
} from '@soirely/api-client';
import {
  DELIVERY_STATE_KEY,
  RECEIPT_GROUP_KEY,
  type ReceiptGroup,
  type Show,
  showAfter,
  showItems,
  shownGroups,
  whoItReached,
  beforeInsetOf,
  beforeLineOf,
  beforeLines,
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
import { type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View, type ViewInstance } from 'react-native';

import { api } from '../../api.ts';
import { currentLocale } from '../../i18n/index.ts';
import { MARKS, providerWords, smsFailureWords, waitingWords } from '../../kit/guestMessages.ts';
import { tokens } from '../../theme/tokens.ts';
import { DeliveryMark, type MarkKey } from '../MessageMarks.tsx';
import { ShapeMark } from '../StatusMark.tsx';
import { Avatar } from '../SettingsParts.tsx';
import { Text } from '../Text.tsx';
import { FilterPicker } from './WhoReached.tsx';
import { showWord } from '../../kit/whoReached.ts';
import { TextAction, type Anchor, anchorUnder } from '../Summary.tsx';
import { ReachBar } from './Thread.tsx';

const RECEIPT_MARK: Record<ReceiptGroup, MarkKey> = {
  inProgress: 'sending',
  held: 'sending',
  bounced: 'bounced',
  failed: 'bounced',
  notConfirmed: 'unconfirmed',
  tooLate: 'notsent',
  optedOut: 'optout',
  skipped: 'notsent',
  noEmail: 'none',
  cant: 'none',
  pageOnly: 'none',
  reached: 'delivered',
};

/** Before you come's demo draws too late as the grey ring with a bar; Reminders to answer keeps the red dash. */
const groupMark = (group: ReceiptGroup, before: boolean): MarkKey =>
  before && group === 'tooLate' ? 'none' : RECEIPT_MARK[group];

const CHANNEL_KEY = { email: 'email', sms: 'sms', whatsapp: 'whatsApp' } as const;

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
  event,
  onChanged,
  send,
  timeZone,
  failed,
  phone,
}: {
  event: OrganisationEvent;
  onChanged: () => void;
  name: AutomaticSendRow['name'];
  send: AutomaticSendDetails | null;
  timeZone: string;
  phone: boolean;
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
          <Receipt
            event={event}
            onChanged={onChanged}
            phone={phone}
            send={send}
            timeZone={timeZone}
            before={name === 'beforeYouCome'}
          />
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
  event,
  onChanged,
  timeZone,
  phone,
  before,
}: {
  event: OrganisationEvent;
  onChanged: () => void;
  send: AutomaticSendDetails;
  timeZone: string;
  phone: boolean;
  before: boolean;
}) {
  const { t } = useTranslation();
  const groups = receiptGroups(send.deliveries, { noEmail: send.noEmailGuests, told: send.told });
  const [picked, setPicked] = useState<Show>('everyone');
  const [filtering, setFiltering] = useState(false);
  const [at, setAt] = useState<Anchor | null>(null);
  const opener = useRef<ViewInstance>(null);
  const who = whoItReached(send.deliveries, { noEmail: send.noEmailGuests, told: send.told });
  const show = showAfter(who, picked);
  if (show !== picked) setPicked(show);
  const items = showItems(who);
  const sections = before
    ? shownGroups(who, show).map(({ group, guests }) => ({
        group,
        guests: guests.map((guest) => guest.lines),
      }))
    : groups;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function mark(guest: GuestMessageDelivery, undo: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (undo) await api.undoGuestMessageTold(event.id, send.id, guest.guestId);
      else await api.markGuestMessageTold(event.id, send.id, guest.guestId);
      setStatus(
        t(undo ? 'eventMessages.who.unmarkedSaid' : 'eventMessages.who.markedSaid', {
          name: guest.name,
        }),
      );
      onChanged();
    } catch {
      setStatus(
        t(undo ? 'eventMessages.who.undoNotSaved' : 'eventMessages.who.markNotSaved', {
          name: guest.name,
        }),
      );
    } finally {
      setBusy(false);
    }
  }
  const of = groups.reduce((sum, one) => sum + one.guests.length, 0);
  const sum = [
    t('eventMessages.reached', { count: send.reached, total: of }),
    ...(send.noEmail ? [t('eventMessages.withNoEmail', { count: send.noEmail })] : []),
  ].join(' · ');
  const count = numberFormat(currentLocale());
  const groupWord = (group: ReceiptGroup) =>
    before && group === 'cant'
      ? t('eventMessages.who.noEmailOrPhone')
      : t(`eventMessages.receipt.${RECEIPT_GROUP_KEY[group]}`);

  return (
    <>
      <Text size={20} weight="bold" accessibilityRole="header">
        {sum}
      </Text>
      <ReachBar
        parts={legendOrder(groups).map(({ group, guests }) => ({
          key: group,
          mark: groupMark(group, before),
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
            accessibilityLabel={`${count.format(guests.length)} ${groupWord(group)}`}
          >
            <ReachMark group={group} mark={groupMark(group, before)} side={14} />
            <Text size={13.5} weight="semibold" accessible={false} style={styles.figures}>
              {count.format(guests.length)}
            </Text>
            <Text size={13.5} weight="medium" accessible={false} style={styles.secondary}>
              {groupWord(group)}
            </Text>
          </View>
        ))}
      </View>
      {before && (
        <>
          <View style={styles.filterHead}>
            <Text size={18} weight="bold" accessibilityRole="header" style={styles.grow}>
              {showWord(t, show)} ·{' '}
              {count.format(items.find((item) => item.key === show)?.count ?? 0)}
            </Text>
            <TextAction
              ref={opener}
              label={t('eventMessages.who.filter')}
              after="down"
              onPress={() => {
                if (phone) setFiltering(true);
                else
                  anchorUnder(opener, (anchor) => {
                    setAt(anchor);
                    setFiltering(true);
                  });
              }}
            />
          </View>
          <FilterPicker
            open={filtering}
            items={items}
            on={show}
            phone={phone}
            at={at}
            opener={opener}
            onChoose={(choice) => {
              setPicked(choice);
              setFiltering(false);
            }}
            onClose={() => setFiltering(false)}
          />
        </>
      )}
      {status !== '' && <Text accessibilityLiveRegion="polite">{status}</Text>}
      {sections.map(({ group, guests }) => (
        <View key={group} style={styles.group}>
          <Text size={14} weight="bold" accessibilityRole="header">
            {`${group === 'told' ? showWord(t, group) : groupWord(group)} · ${count.format(guests.length)}`}
          </Text>
          <View>
            {guests.map((lines, index) => (
              <View key={lines[0]?.guestId}>
                {index > 0 && <View style={styles.hairline} />}
                <SentTo
                  lines={before ? beforeLines(lines) : lines}
                  timeZone={timeZone}
                  before={before}
                />
                {before &&
                  group !== 'reached' &&
                  event.permissions.includes('messages.manage') &&
                  lines[0] && (
                    <TextAction
                      label={t(
                        group === 'told'
                          ? 'eventMessages.who.undo'
                          : 'eventMessages.who.toldInPerson',
                      )}
                      onPress={() => {
                        if (lines[0]) void mark(lines[0], group === 'told');
                      }}
                    />
                  )}
              </View>
            ))}
          </View>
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
  const own = lines.map((delivery) => (before ? beforeWordsOf(t, delivery) : null));
  const parts = lines.map((delivery, index) => own[index]?.line ?? lineOf(t, delivery, timeZone));
  const words = parts.map(({ word, reason }) => [word, reason].filter(Boolean).join(' · '));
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
      <Avatar initials={letters} side={40} tone={4} />
      <View style={styles.grow}>
        <Text size={16} weight="semibold" accessible={false} wholeLines={1.3}>
          {name}
        </Text>
        <View style={styles.lines}>
          {lines.map((delivery, index) => {
            const { word, reason } = parts[index] ?? { word: '', reason: null };

            return (
              <View key={delivery.channel} style={styles.line}>
                <View style={styles.markAt}>
                  <ReachMark
                    group={receiptGroupOf(delivery)}
                    mark={markOf(delivery, before)}
                    side={15}
                  />
                </View>
                <View style={styles.words}>
                  <Text
                    size={14}
                    weight="semibold"
                    accessible={false}
                    wholeLines={1.4}
                    style={reason == null && styles.roomy}
                  >
                    {word}
                  </Text>
                  {reason != null && (
                    <Text
                      size={14}
                      weight="medium"
                      accessible={false}
                      wholeLines={1.4}
                      style={[styles.secondary, styles.roomy]}
                    >
                      {`· ${reason}`}
                    </Text>
                  )}
                  {unders[index] != null && (
                    <Text
                      size={14}
                      weight="medium"
                      accessible={false}
                      wholeLines={1.4}
                      style={[styles.secondary, styles.under]}
                    >
                      {unders[index]}
                    </Text>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** Before you come's line in its demo's words: the kind `beforeLineOf` decides, and the line under it. */
function beforeWordsOf(
  t: TFunction,
  delivery: GuestMessageDelivery,
): { line: ReachWords; under: string | null } | null {
  const own = beforeLineOf(delivery);

  if (own == null) return null;

  const channel = t(`eventMessages.${CHANNEL_KEY[delivery.channel]}`);
  const line: ReachWords =
    own.kind === 'held'
      ? { word: both(channel, t('eventMessages.receipt.held')), reason: null }
      : own.kind === 'tooLate'
        ? { word: both(channel, t('eventMessages.notSentTooLate')), reason: null }
        : {
            word: t('eventMessages.automatic.notReached'),
            reason: t(`eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`),
          };

  return {
    line,
    under: own.under == null ? null : t(`eventMessages.automatic.${own.under}`),
  };
}

/** Held draws sc-3966's amber bars, as its demo does; every other group its delivery mark. */
function ReachMark({ group, mark, side }: { group: ReceiptGroup; mark?: MarkKey; side: number }) {
  if (group === 'held') return <ShapeMark kind="paused" side={side} ink={tokens.colorAttention} />;

  return <DeliveryMark mark={mark ?? RECEIPT_MARK[group]} side={side} />;
}

/** A text waiting for the morning is still going; a failed one is the bounced cross, a stopped one the optout slash, as the demo draws them. */
function markOf(delivery: GuestMessageDelivery, before: boolean): MarkKey {
  if (smsFailed(delivery)) return 'bounced';

  return delivery.state === 'not_sent'
    ? groupMark(receiptGroupOf(delivery), before)
    : MARKS[delivery.state];
}

/** The semibold word, the channel and its state as the demo has them, and the secondary reason or time after it. */
type ReachWords = { word: string; reason: string | null };

const both = (channel: string, state: string) => `${channel} · ${state}`;

/** The channel and the state, then why, or when it reached them; a guest with no address has the channel and why; a text waiting for the morning, held for credits or too late says so as a manual text does (sc-3946). */
function lineOf(t: TFunction, delivery: GuestMessageDelivery, eventZone: string): ReachWords {
  const channel = t(`eventMessages.${CHANNEL_KEY[delivery.channel]}`);
  const time = (at: string, timeZone: string) =>
    new Intl.DateTimeFormat(currentLocale(), {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }).format(new Date(at));

  if (delivery.state === 'queued' && delivery.waitsForMorning === true)
    return {
      word: channel,
      reason: waitingWords(t, currentLocale()),
    };
  if (delivery.state === 'queued' && delivery.held === 'credits')
    return { word: both(channel, t('eventMessages.heldForCredits')), reason: null };
  if (delivery.state === 'not_sent' && delivery.reason === 'too_late')
    return { word: both(channel, t('eventMessages.notSentTooLate')), reason: null };
  if (smsFailed(delivery))
    return {
      word: both(channel, t('eventMessages.receipt.failed')),
      reason: smsFailureWords(t, delivery.reason, delivery.code) || null,
    };

  const why =
    delivery.state === 'not_sent'
      ? t(`eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`)
      : (providerWords(t, delivery.state, delivery.code) ??
        (delivery.at == null || delivery.state === 'queued' ? null : time(delivery.at, eventZone)));
  const word =
    delivery.state === 'not_sent' && delivery.reason === 'no_address'
      ? channel
      : both(channel, t(`eventMessages.${DELIVERY_STATE_KEY[delivery.state]}`));

  return { word, reason: why || null };
}

/** The app sells no credits (sc-3948). */
function BeforeInset({ deliveries }: { deliveries: readonly GuestMessageDelivery[] }) {
  const { t } = useTranslation();
  const inset = beforeInsetOf(deliveries);

  if (inset == null) return null;

  const held = inset.kind === 'held';
  const word = held ? t('eventMessages.receipt.held') : t('eventMessages.notSentTooLate');
  const line = t(`eventMessages.automatic.${inset.line}`);
  const notInApp = held ? t('eventMessages.creditsNotInApp') : null;

  return (
    <View
      style={styles.inset}
      accessible
      accessibilityLabel={[word, line, notInApp].filter(Boolean).join(', ')}
      testID={`messages.autoSent.${held ? 'held' : 'tooLate'}`}
    >
      <View style={styles.insetTop}>
        <ReachMark group={held ? 'held' : 'tooLate'} mark="none" side={15} />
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
  filterHead: { flexDirection: 'row', alignItems: 'center' },
  group: { gap: tokens.spaceSm, marginTop: tokens.spaceSm },
  person: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spaceLg,
    paddingVertical: tokens.spaceLg,
  },
  hairline: { height: 1, marginLeft: 52, backgroundColor: tokens.colorBorder },
  grow: { flex: 1 },
  lines: { gap: tokens.spaceXs, marginTop: tokens.spaceXs },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  markAt: { paddingTop: tokens.spaceHair },
  words: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: tokens.spaceXxs },
  roomy: { flexGrow: 1 },
  under: { width: '100%' },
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
