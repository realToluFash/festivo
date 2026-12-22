import type { AutomaticMessages, ConversationCounts } from '@soirely/api-client';

import type { LayoutKind } from '../../layout/classify.ts';
import {
  TALK_GUESTS,
  guestAt,
  guestQuestion,
  talkGuest,
  wholeScroll,
  type TalkLanguage,
} from '../conversationTextSize/conversationTextSizeRules.ts';

export type ListLanguage = TalkLanguage;
export type ListSize = 'one' | 'many';
export type ListArrangement = 'auto' | 'whole' | 'pinned';
export type ListSender = 'none' | 'shown';
export type ListCount = 'list' | 'none' | 'one' | 'ten' | 'mixed';
export type ListAt = 'top' | 'end';

export const LIST_LANGUAGES: readonly { key: ListLanguage; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'fr', label: 'Français' },
];

export const LIST_SIZES: readonly { key: ListSize; label: string }[] = [
  { key: 'one', label: 'One guest' },
  { key: 'many', label: 'Enough guests to scroll' },
];

export const LIST_SENDERS: readonly { key: ListSender; label: string }[] = [
  { key: 'none', label: 'Guests only' },
  { key: 'shown', label: 'With an unmatched sender' },
];

export const LIST_COUNTS: readonly { key: ListCount; label: string }[] = [
  { key: 'list', label: 'The rows above' },
  { key: 'none', label: 'Nothing waiting' },
  { key: 'one', label: '1 waiting' },
  { key: 'ten', label: '10 waiting' },
  { key: 'mixed', label: '10 waiting, 2 not matched' },
];

export const LIST_ATS: readonly { key: ListAt; label: string }[] = [
  { key: 'top', label: 'The top' },
  { key: 'end', label: 'The end of the list' },
];

export const LIST_ARRANGEMENTS: readonly { key: ListArrangement; label: string }[] = [
  { key: 'auto', label: 'By this phone’s text size' },
  { key: 'whole', label: 'Composer in the scroll' },
  { key: 'pinned', label: 'Composer pinned' },
];

function oneOf<Key extends string>(
  options: readonly { key: Key }[],
  raw: string | undefined,
  fallback: Key,
): Key {
  return options.find((option) => option.key === raw)?.key ?? fallback;
}

export const listLanguageOf = (raw?: string) => oneOf(LIST_LANGUAGES, raw, 'en');
export const listSizeOf = (raw?: string) => oneOf(LIST_SIZES, raw, 'one');
export const listArrangementOf = (raw?: string) => oneOf(LIST_ARRANGEMENTS, raw, 'auto');
export const listSenderOf = (raw?: string) => oneOf(LIST_SENDERS, raw, 'none');
export const listCountOf = (raw?: string) => oneOf(LIST_COUNTS, raw, 'list');
export const listAtOf = (raw?: string) => oneOf(LIST_ATS, raw, 'top');

const COUNTS: Readonly<Record<Exclude<ListCount, 'list'>, ConversationCounts>> = {
  none: { waiting: 0, notMatched: 0 },
  one: { waiting: 1, notMatched: 0 },
  ten: { waiting: 10, notMatched: 0 },
  mixed: { waiting: 10, notMatched: 2 },
};

/**
 * Whether the To chip and Write to your guests join the end of the list's scroll rather than sitting pinned above the tab bar: on a phone from the same 1.35 a guest's conversation scrolls whole from (sc-191235), so at iOS accessibility XXXL on an iPhone SE every row can be brought clear of them (sc-193351). A tablet keeps the composer pinned at every size.
 */
export function composerScrolls(
  arrangement: ListArrangement,
  fontScale: number,
  kind: LayoutKind,
): boolean {
  return wholeScroll(arrangement, fontScale, kind);
}

export interface ListedGuest {
  guest: number;
  name: string;
  line: string;
  at: string;
}

/** Sample data: one guest's conversation, or twelve, newest first, each a guest's last question waiting in Needs you. */
export function listedGuests(language: ListLanguage, size: ListSize): readonly ListedGuest[] {
  const count = size === 'one' ? 1 : TALK_GUESTS.length;

  return Array.from({ length: count }, (_, guest) => ({
    guest,
    name: talkGuest(guest).name,
    line: guestQuestion(language, guest),
    at: guestAt(guest),
  }));
}

export function conversationHref(language: ListLanguage, guest: number): string {
  return `/demo/conversation-text-size?lang=${language}&guest=${guest}`;
}

export interface ListedSender {
  address: string;
  said: string;
  at: string;
}

/** Sample data: the Messages demo's sender Soirely could not match to a guest, who wrote by email at 18:09, so their row comes second, after the first guest's. */
export const UNMATCHED_SENDER: ListedSender = {
  address: 'm.dubois@orange.fr',
  said: 'Camille and I will both be there. Marc',
  at: '18:09',
};

/** Sample data: a second sender Soirely could not match, for sc-195847's 10 waiting and 2 not matched. */
const SECOND_SENDER: ListedSender = {
  address: 'tunde.bakare@gmail.com',
  said: 'Is there parking at the venue?',
  at: '17:33',
};

export interface ShownList {
  guests: readonly ListedGuest[];
  senders: readonly ListedSender[];
}

/** Sample data: the rows under Needs you. A Messages tab count of sc-195847's sets them, its waiting as guests' rows and its not matched as unmatched senders' rows, so the list, Needs you's number and the badge agree; otherwise the list and the unmatched sender chosen. */
export function shownList(
  count: ListCount,
  language: ListLanguage,
  size: ListSize,
  sender: ListSender,
): ShownList {
  if (count === 'list') {
    return {
      guests: listedGuests(language, size),
      senders: sender === 'shown' ? [UNMATCHED_SENDER] : [],
    };
  }

  const { waiting, notMatched } = COUNTS[count];

  return {
    guests: listedGuests(language, 'many').slice(0, waiting),
    senders: [UNMATCHED_SENDER, SECOND_SENDER].slice(0, notMatched),
  };
}

/** What the event's conversation counts would return for the rows shown, for the Messages tab's badge. */
export function listCounts({ guests, senders }: ShownList): ConversationCounts {
  return { waiting: guests.length, notMatched: senders.length };
}

export type ListedRow =
  { kind: 'guest'; guest: ListedGuest } | { kind: 'sender'; sender: ListedSender };

/** The rows newest first, a sender before a guest who wrote at the same minute. */
export function newestFirst({ guests, senders }: ShownList): readonly ListedRow[] {
  const at = (row: ListedRow) => (row.kind === 'guest' ? row.guest.at : row.sender.at);

  return [
    ...senders.map((sender): ListedRow => ({ kind: 'sender', sender })),
    ...guests.map((guest): ListedRow => ({ kind: 'guest', guest })),
  ].sort((one, other) => at(other).localeCompare(at(one)));
}

/** Sample data: the guests To's All guests counts, the Messages demo's 142, so the chip reads All guests · 142 as the product's does. */
export const ALL_GUESTS_COUNT = 142;

/** Sample data: the event's Automatic messages, published, with Reminders to answer and Before you come both on, as the Messages demo's. */
export const AUTOMATIC_CARD: AutomaticMessages = {
  published: true,
  rows: [
    {
      key: 'reminders',
      on: true,
      available: true,
      unavailable: false,
      noReplyBy: false,
      time: '10:00',
      next: null,
      waiting: 0,
      texts: false,
    },
    {
      key: 'beforeYouCome',
      on: true,
      available: true,
      texts: false,
      time: '10:00',
      next: null,
      sent: null,
      waiting: 0,
    },
  ],
};
