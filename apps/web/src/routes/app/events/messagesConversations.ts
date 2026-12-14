import type {
  ConversationCounts,
  ConversationItem,
  ConversationRow,
  ConversationSender,
  GuestMessageChannel,
  InboundChannel,
} from '@soirely/api-client';
import type { TFunction } from 'i18next';

export function isPersonKey(key: string): boolean {
  return key.startsWith('guest:') || key.startsWith('sender:');
}

export function personRows(rows: readonly ConversationRow[]) {
  return rows.filter((row) => row.kind !== 'message');
}

/** A message to many in Needs you while its Not reached names anyone, by message id with its count. */
export function notReachedOf(rows: readonly ConversationRow[]): ReadonlyMap<string, number> {
  return new Map(
    rows.flatMap((row) =>
      row.kind === 'message' && row.tag === 'notReached' && row.section === 'needsYou'
        ? [[row.messageId, row.notReached ?? 0] as const]
        : [],
    ),
  );
}

export function channelWord(channel: InboundChannel | null, t: TFunction): string | null {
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

export function answerChannelWord(channel: GuestMessageChannel, t: TFunction): string {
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
  t: TFunction,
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
export function movedSenderLine(sender: ConversationSender, t: TFunction): string {
  return [
    sender.address,
    sender.matched === 'byHand'
      ? t('eventMessages.matchedByHand')
      : t('eventMessages.sharedBy', { count: sender.sharedBy }),
  ]
    .filter((part) => part != null)
    .join(' · ');
}

export function initialsOf(name: string | null): string {
  const words = (name ?? '').trim().split(/\s+/u).filter(Boolean);

  return words
    .slice(0, 2)
    .map((word) => [...word][0]?.toLocaleUpperCase() ?? '')
    .join('');
}

/** "3 waiting · 1 not matched", a part that is 0 left out; null with both at 0. */
export function countWords(
  t: TFunction,
  { waiting, notMatched }: ConversationCounts,
): { words: string; name: string } | null {
  const parts = [
    ...(waiting > 0 ? [t('eventMessages.waitingCount', { count: waiting })] : []),
    ...(notMatched > 0 ? [t('eventMessages.notMatchedCount', { count: notMatched })] : []),
  ];

  return parts.length === 0
    ? null
    : {
        words: parts.join(' · '),
        name: [t('eventNav.messages'), ...parts].join(', '),
      };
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

const KEYS_STORE = 'soirely.messages.singleKeys';

/** The single-key shortcuts stay as the person left them in this browser (WCAG 2.2 SC 2.1.4). */
export function singleKeysOn(storage: Pick<Storage, 'getItem'> | null = safeStorage()): boolean {
  return storage?.getItem(KEYS_STORE) !== 'off';
}

export function setSingleKeysOn(
  on: boolean,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null = safeStorage(),
): void {
  if (on) storage?.removeItem(KEYS_STORE);
  else storage?.setItem(KEYS_STORE, 'off');
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export type SingleKey = 'next' | 'previous' | 'done' | 'reply' | 'new';

/** What a key press asks for, or null when no single key acts: off, a modifier held, typing, or a menu, picker or dialog open. */
export function singleKeyOf(
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'target'>,
  { on, overlay, manage }: { on: boolean; overlay: boolean; manage: boolean },
): SingleKey | null {
  if (!on || overlay || event.metaKey || event.ctrlKey || event.altKey) return null;
  if (inField(event.target)) return null;

  switch (event.key.toLowerCase()) {
    case 'j':
      return 'next';
    case 'k':
      return 'previous';
    case 'e':
      return manage ? 'done' : null;
    case 'r':
      return manage ? 'reply' : null;
    case 'c':
      return manage ? 'new' : null;
    default:
      return null;
  }
}

function inField(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;

  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** The row J or K moves to from `here`, in the order the list shows them, never past either end. */
export function stepRow(
  order: readonly string[],
  here: string | null,
  step: 'next' | 'previous',
): string | null {
  const at = here == null ? -1 : order.indexOf(here);

  if (at < 0) return order[0] ?? null;

  return order[step === 'next' ? at + 1 : at - 1] ?? null;
}
