import { type Messages, badgeOf } from '../messages/MessagesModel.ts';
import type { GuestKey } from '../messages/MessagesSample.ts';
import { say } from '../messages/MessagesWords.ts';
import type { NeedsState } from './NeedsYouModel.ts';

/** The counts GET /api/events/{id}/conversations/counts returns: Messages' Needs you, guests and unmatched senders. */
export interface MessageCounts {
  waiting: number;
  notMatched: number;
}

export type MessagesLoad = 'loading' | 'failed' | 'loaded' | 'refreshFailed';
export type DatesLoad = 'loading' | 'failed' | 'loaded';

export const MESSAGES_NEEDS_WORDS = {
  entry: 'Messages',
  loading: 'Loading the messages…',
  failed: 'The messages did not load.',
  refreshFailed: 'The messages did not refresh.',
} as const;

export interface MessagesEntry {
  count: number;
  words: string;
  name: string;
}

/** Replying and matching both need messages.manage (ConversationsController), so a reader without it acts on neither. */
export function canActOnMessages(permissions: readonly string[], m: Messages): boolean {
  return permissions.includes('messages.manage') && !m.noManage && !m.forbidden;
}

/** The list's own counts, so the entry and Messages > Needs you never disagree. Null only while the list itself has none. */
export function countsOf(m: Messages, here: boolean): MessageCounts | null {
  if (!here) return { waiting: 0, notMatched: 0 };
  const badge = badgeOf(m);

  return badge == null ? null : { waiting: badge.waiting, notMatched: badge.notMatched };
}

export function entryOf(counts: MessageCounts): MessagesEntry | null {
  const count = counts.waiting + counts.notMatched;
  if (count === 0) return null;

  return {
    count,
    words: say.counts(counts.waiting, counts.notMatched),
    name: say.badgeName(counts.waiting, counts.notMatched),
  };
}

export interface NeedsSummary {
  entry: MessagesEntry | null;
  total: number | null;
  allClear: boolean;
  messagesLine: 'loading' | 'failed' | 'refreshFailed' | null;
}

export function needsSummary({
  rows,
  dates,
  messages,
  counts,
  acts,
}: {
  rows: number;
  dates: DatesLoad;
  messages: MessagesLoad;
  counts: MessageCounts | null;
  acts: boolean;
}): NeedsSummary {
  const known = messages === 'loaded' || messages === 'refreshFailed' ? counts : null;
  const entry = acts && known != null ? entryOf(known) : null;
  const messagesKnown = !acts || known != null;
  const total = dates === 'loaded' && messagesKnown ? rows + (entry?.count ?? 0) : null;

  return {
    entry,
    total,
    allClear: total === 0,
    messagesLine: !acts
      ? null
      : known == null
        ? messages === 'failed'
          ? 'failed'
          : 'loading'
        : messages === 'refreshFailed'
          ? 'refreshFailed'
          : null,
  };
}

const MESSAGES_START: Partial<Record<NeedsState, { load: MessagesLoad; done: GuestKey[] }>> = {
  needsYou: { load: 'loaded', done: ['ines', 'lucia', 'kwame', 'unknown'] },
  needsYouOne: { load: 'loaded', done: ['ines', 'lucia', 'kwame', 'unknown'] },
  needsYouOverdue: { load: 'loaded', done: ['ines', 'lucia', 'kwame', 'unknown'] },
  needsYouGiven: { load: 'loaded', done: ['ines', 'lucia', 'kwame', 'unknown'] },
  needsYouWaitingOnly: { load: 'loaded', done: ['unknown'] },
  needsYouNotMatchedOnly: { load: 'loaded', done: ['ines', 'lucia', 'kwame'] },
  needsYouNothing: { load: 'loaded', done: ['ines', 'lucia', 'kwame', 'unknown'] },
  needsYouMessagesLoading: { load: 'loading', done: [] },
  needsYouMessagesFailed: { load: 'failed', done: [] },
  needsYouRefreshFailed: { load: 'refreshFailed', done: [] },
};

export function messagesLoadOf(state: NeedsState | null): MessagesLoad {
  return (state == null ? undefined : MESSAGES_START[state])?.load ?? 'loaded';
}

export function seedNeedsMessages(m: Messages, state: NeedsState | null): Messages {
  const done = (state == null ? undefined : MESSAGES_START[state])?.done ?? [];

  return done.length === 0 ? m : { ...m, done: [...new Set([...m.done, ...done])] };
}
