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

/** Where the sender's row goes among the guests', newest first. */
export function senderPlace(guests: readonly ListedGuest[], sender: ListedSender): number {
  return guests.filter((one) => one.at > sender.at).length;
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

/** What the Messages tab's badge counts, as the product's: each guest waiting in Needs you, and the unmatched sender when shown. */
export function listCounts(guests: readonly ListedGuest[], sender: ListSender): ConversationCounts {
  return { waiting: guests.length, notMatched: sender === 'shown' ? 1 : 0 };
}
