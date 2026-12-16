import { ApiError } from '@soirely/api-client';
import type { ConversationCounts, ConversationRow } from '@soirely/api-client';
import type { TFunction } from 'i18next';

export {
  channelWord,
  guestConversationSummary,
  answerChannelWord,
  personRowWords,
  movedSenderLine,
  conversationInitials as initialsOf,
  withDayLines,
} from '@soirely/domain';

export function isPersonKey(key: string): boolean {
  return key.startsWith('guest:') || key.startsWith('sender:');
}

export function personRows(rows: readonly ConversationRow[]) {
  return rows.filter((row) => row.kind !== 'message');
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

export type ConversationActionFailure = 'offline' | 'refused' | 'role' | 'unconfirmed';

export function actionFailureOf(error: unknown): ConversationActionFailure {
  if (!(error instanceof ApiError)) return 'unconfirmed';
  return error.status === 403 ? 'role' : 'refused';
}

export function failureWords(
  error: unknown,
  t: TFunction,
  unknownOutcome:
    'eventMessages.failOffline' | 'tellGuests.failUnconfirmed' = 'eventMessages.failOffline',
): string {
  if (error instanceof ApiError) {
    if (error.status === 404) return t('eventMessages.failDeleted');
    if (error.status === 409) return error.problem.title;
  }

  const failure = actionFailureOf(error);
  if (failure === 'unconfirmed') return t(unknownOutcome);
  if (failure === 'role') return t('eventMessages.failRole');
  return t('eventMessages.failRefused');
}
