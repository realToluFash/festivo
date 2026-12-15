import type {
  Conversation,
  ConversationItem,
  ConversationRow,
  ConversationSender,
  DeliveryState,
  GuestMessageChannel,
  InboundChannel,
  MessageConversationRow,
} from '@soirely/api-client';
import { listFormat } from './locales.ts';
import { formatEventClock } from './datetime.ts';

type Translate = (
  ...args: [key: string] | [key: string, options: Record<string, string | number>]
) => string;

export function messageConversationRows(
  rows: readonly ConversationRow[],
): ReadonlyMap<string, MessageConversationRow> {
  return new Map(rows.filter((row) => row.kind === 'message').map((row) => [row.key, row]));
}

export function channelWord(channel: InboundChannel | null, t: Translate): string | null {
  switch (channel) {
    case 'email':
      return t('eventMessages.email');
    case 'sms':
      return t('eventMessages.sms');
    case 'whatsapp':
      return t('eventMessages.whatsApp');
    case 'page':
      return t('eventMessages.onTheirPage');
    default:
      return null;
  }
}

const DELIVERY_PROGRESS = {
  not_sent: 0,
  bounced: 0,
  reported_as_spam: 0,
  queued: 1,
  sent: 2,
  delivered: 3,
  read: 4,
} satisfies Record<DeliveryState, number>;

const PROGRESS_WORDS = [
  'eventMessages.stateNotSent',
  'guestList.conversationSending',
  'eventMessages.stateSent',
  'eventMessages.stateDelivered',
  'eventMessages.stateRead',
] as const;

export function guestConversationSummary(
  conversation: Pick<Conversation, 'items' | 'done'>,
  locale: string,
  t: Translate,
): { count: number; line: string } | null {
  const messages = conversation.items.filter(
    (item) => item.type === 'answer' || item.kind === 'message',
  );
  const latest = messages.at(-1);
  if (!latest) return null;

  const firstLine =
    latest.type === 'answer' && latest.notice === 'invitation'
      ? t('eventMessages.invite.title')
      : (latest.text.split(/\r?\n/u)[0] ?? '');
  let details: (string | null)[];
  if (latest.type === 'theirs') {
    details = [
      latest.channel === 'page'
        ? t('guestList.conversationTheirPage')
        : channelWord(latest.channel, t),
      t(conversation.done ? 'eventMessages.doneHeading' : 'guestList.conversationWaiting'),
    ];
  } else if (latest.deliveries.length === 0) {
    details = [t('eventMessages.onTheirPage')];
  } else {
    const through = latest.deliveries.filter((delivery) => DELIVERY_PROGRESS[delivery.state] > 0);
    const named = through.length === 0 ? latest.deliveries : through;
    const channels = [...new Set(named.map((delivery) => delivery.channel))];
    const reached = Math.max(
      ...latest.deliveries.map((delivery) => DELIVERY_PROGRESS[delivery.state]),
    );
    details = [
      listFormat(locale, { style: 'long', type: 'conjunction' }).format(
        channels.map((channel) => channelWord(channel, t) ?? ''),
      ),
      t(PROGRESS_WORDS[reached] ?? PROGRESS_WORDS[0]),
    ];
  }
  return { count: messages.length, line: [firstLine, ...details].filter(Boolean).join(' · ') };
}

export function answerChannelWord(channel: GuestMessageChannel, t: Translate): string {
  return t(
    channel === 'email'
      ? 'eventMessages.answerChannelEmail'
      : channel === 'sms'
        ? 'eventMessages.answerChannelSms'
        : 'eventMessages.answerChannelWhatsApp',
  );
}

export function personRowWords(
  row: Exclude<ConversationRow, { kind: 'message' }>,
  t: Translate,
): { title: string; line: string; tag: string | null } {
  const title =
    row.kind === 'guest'
      ? (row.name ?? t('eventMessages.guestNoName'))
      : (row.address ?? t('eventMessages.unknownSender'));
  const line = [channelWord(row.channel, t), row.firstLine]
    .filter((part): part is string => part != null && part !== '')
    .join(' · ');

  return { title, line, tag: row.kind === 'sender' ? t('eventMessages.notMatched') : null };
}

/** The line under a guest's name when Soirely did not match their sender by its own address or number alone: the address where the member may see it, and how it came to be on this guest. */
export function movedSenderLine(sender: ConversationSender, t: Translate): string {
  return [sender.address, senderMatchReason(sender, t)].filter((part) => part != null).join(' · ');
}

function senderMatchReason(sender: ConversationSender, t: Translate): string {
  return sender.matched === 'byHand'
    ? t('eventMessages.matchedByHand')
    : t('eventMessages.sharedBy', { count: sender.sharedBy });
}

export function conversationSenders(
  conversation: Pick<Conversation, 'senders' | 'items'>,
  timeZone: string,
  locale: string,
  t: Translate,
) {
  const senders = conversation.senders ?? [];
  const dates = new Map(conversation.items.map((item) => [item.id, item.at]));
  const choices = senders.map((sender) => {
    const alike = senders.filter(
      (other) =>
        other.address == null &&
        other.channel === sender.channel &&
        other.matched === sender.matched,
    );
    const numbered = sender.address == null && alike.length > 1;
    const email = sender.channel === 'email';
    const label = email ? 'eventMessages.senderEmail' : 'eventMessages.senderNumber';
    const title =
      sender.address ?? (numbered ? t(`${label}Nth`, { n: alike.indexOf(sender) + 1 }) : t(label));
    const at = dates.get(sender.senderId);
    const line = [channelWord(sender.channel, t), senderMatchReason(sender, t)].join(' · ');

    return {
      ...sender,
      title,
      line:
        numbered && at != null
          ? t('eventMessages.senderLast', { line, time: formatEventClock(at, timeZone, locale) })
          : line,
    };
  });
  const senderIds = new Set(senders.map((sender) => sender.senderId));
  let latestId = senders[0]?.senderId;
  for (const item of conversation.items) {
    if (senderIds.has(item.id)) latestId = item.id;
  }

  return { choices, latestId };
}

export type ConversationSenderChoice = ReturnType<typeof conversationSenders>['choices'][number];

export function moveSenderHint(sender: ConversationSender, name: string, t: Translate): string {
  if (sender.address != null)
    return t('eventMessages.moveSenderHint', { address: sender.address, name });

  return t(
    sender.channel === 'email' ? 'eventMessages.moveSenderEmail' : 'eventMessages.moveSenderNumber',
    { name },
  );
}

export function matchEmailHint(
  address: string | null | undefined,
  name: string,
  t: Translate,
): string {
  return address == null
    ? t('eventMessages.matchEmailHidden', { name })
    : t('eventMessages.matchEmailAddress', { address, name });
}

export function conversationInitials(name: string | null): string {
  const words = (name ?? '').trim().split(/\s+/u).filter(Boolean);

  return words
    .slice(0, 2)
    .map((word) => [...word][0]?.toLocaleUpperCase() ?? '')
    .join('');
}

/** The items of a conversation, each with whether a day line goes above it: the first of each day in the event's zone. */
export function withDayLines(
  items: readonly ConversationItem[],
  timeZone: string,
): { item: ConversationItem; dayLine: boolean }[] {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  let last: string | null = null;

  return items.map((item) => {
    const on = day.format(new Date(item.at));
    const dayLine = on !== last;
    last = on;

    return { item, dayLine };
  });
}
