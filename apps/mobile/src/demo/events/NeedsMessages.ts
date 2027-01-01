import type { ConversationCounts } from '@soirely/api-client';
import type { ConversationCountsRead } from '../../kit/eventNeeds.ts';
import { type Messages, badgeOf } from '../messages/MessagesModel.ts';
import type { GuestKey } from '../messages/MessagesSample.ts';
import type { NeedsState } from './NeedsYouModel.ts';

type MessagesLoad = 'loading' | 'failed' | 'loaded' | 'refreshFailed';

/** Replying and matching both need messages.manage (ConversationsController), so a reader without it acts on neither. */
export function canActOnMessages(permissions: readonly string[], m: Messages): boolean {
  return permissions.includes('messages.manage') && !m.noManage && !m.forbidden;
}

/** The list's own counts, so the entry and Messages > Needs you never disagree. Null only while the list itself has none. */
export function countsOf(m: Messages, here: boolean): ConversationCounts | null {
  if (!here) return { waiting: 0, notMatched: 0 };
  const badge = badgeOf(m);

  return badge == null ? null : { waiting: badge.waiting, notMatched: badge.notMatched };
}

export function messagesReadOf(
  m: Messages,
  here: boolean,
  load: MessagesLoad,
): ConversationCountsRead {
  return {
    counts: load === 'loaded' || load === 'refreshFailed' ? countsOf(m, here) : null,
    failed: load === 'failed' || load === 'refreshFailed',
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
