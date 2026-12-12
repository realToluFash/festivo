import { ApiError, type AssistantAnswer, type AssistantMessage } from '@soirely/api-client';
import {
  type AnswerLinkScope,
  type AnswerPart,
  answerBlocks,
  answerSpokenText,
  unitFormat,
} from '@soirely/domain';

import type { EventPlace } from './eventNav.ts';

/** The API's limit on one conversation, its turns and tool turns counted (AssistantController MAX_MESSAGES). */
export const MAX_MESSAGES = 200;

export const WORKING_FROM_S = 3;

/** On a tablet on its side, the panel beside the area. */
export const PANEL_WIDTH = 372;

/** sc-3991's switch is read again this often, so Off hides the button within a minute without leaving the event. */
export const OFF_CHECK_MS = 45_000;

/** Every area is Explains only until its flow lands (sc-147449 and the rest). */
export const ASSISTANT_CONTEXT = 'organiser';

export interface AssistantTurn {
  question: string;
  /** As the model wrote it, guest references and all, so it goes back to the chat unchanged. */
  answer: string;
  lookedAt: readonly string[];
  names: Readonly<Record<string, string>>;
}

export interface Conversation {
  sessionId: string;
  turns: readonly AssistantTurn[];
}

/** What shows over the kept question in place of an answer. */
export type Notice = 'busy' | 'busy429' | 'refused' | 'failed';

export type Refusal =
  { kind: 'off' } | { kind: 'unavailable' } | { kind: 'notice'; notice: Notice; holdMs: number };

export function canAsk(text: string): boolean {
  return text.trim() !== '';
}

export function isFull(turns: readonly AssistantTurn[]): boolean {
  return turns.length * 2 >= MAX_MESSAGES;
}

export function offersTryAgain(notice: Notice | null): boolean {
  return notice === 'busy' || notice === 'busy429' || notice === 'failed';
}

/** Ask sends only a question with words in it, online, with nothing pending, and no notice holding the question for Try again. */
export function askable({
  typed,
  online,
  pending,
  notice,
  full,
}: {
  typed: string;
  online: boolean;
  pending: string | null;
  notice: Notice | null;
  full: boolean;
}): boolean {
  return canAsk(typed) && online && !full && pending == null && !offersTryAgain(notice);
}

/** Try again asks the kept question again once Retry-After has passed, online and with nothing pending. */
export function retryable({
  typed,
  online,
  pending,
  heldMs,
}: {
  typed: string;
  online: boolean;
  pending: string | null;
  heldMs: number;
}): boolean {
  return canAsk(typed) && online && pending == null && heldMs <= 0;
}

/** Retry-After in seconds or as a date (RFC 9110 §10.2.3); nothing usable holds nothing. */
export function retryAfterMs(error: unknown, now = Date.now()): number {
  const header = error instanceof ApiError ? error.response?.headers.get('Retry-After') : null;
  if (header == null || header.trim() === '') return 0;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(header);

  return Number.isNaN(at) ? 0 : Math.max(0, at - now);
}

/** A 429 is Busy held until Retry-After (RFC 6585 §4); a 500 or any error the AC does not name is Could not answer. */
export function refusalOf(error: unknown, now = Date.now()): Refusal {
  if (!(error instanceof ApiError)) return { kind: 'notice', notice: 'failed', holdMs: 0 };
  if (error.is('assistant_off')) return { kind: 'off' };
  if (error.is('assistant_unavailable')) return { kind: 'unavailable' };
  if (error.status === 429)
    return { kind: 'notice', notice: 'busy429', holdMs: retryAfterMs(error, now) };
  if (error.is('assistant_busy')) return { kind: 'notice', notice: 'busy', holdMs: 0 };
  if (error.is('assistant_refused')) return { kind: 'notice', notice: 'refused', holdMs: 0 };

  return { kind: 'notice', notice: 'failed', holdMs: 0 };
}

/** Offline first: then nothing can be asked, whatever the last answer was. */
export function noticeKey(notice: Notice | null, online: boolean): string | null {
  if (!online) return 'assistant.offline';
  if (notice === 'busy' || notice === 'busy429') return 'assistant.busy';
  if (notice === 'refused') return 'assistant.refused';
  if (notice === 'failed') return 'assistant.failed';

  return null;
}

/** Typing over Busy, Refused or Could not answer clears it; a 429 stays until its Try again. */
export function noticeAfterTyping(notice: Notice | null): Notice | null {
  return notice === 'busy429' ? notice : null;
}

export function turnOf(question: string, answer: AssistantAnswer): AssistantTurn {
  return {
    question,
    answer: answer.text,
    lookedAt: answer.lookedAt,
    names: Object.fromEntries(
      Object.entries(answer.references).map(([ref, guest]) => [ref, guest.name]),
    ),
  };
}

export function messagesOf(turns: readonly AssistantTurn[], question?: string): AssistantMessage[] {
  return [
    ...turns.flatMap((turn): AssistantMessage[] => [
      { role: 'user', content: turn.question },
      { role: 'assistant', content: turn.answer },
    ]),
    ...(question == null ? [] : [{ role: 'user' as const, content: question }]),
  ];
}

export function showsStartAgain(turns: readonly AssistantTurn[], pending: string | null): boolean {
  return turns.length > 0 || pending != null;
}

/** Exactly the list the server returned for the turn (sc-3984); an empty list still says so. */
export function lookedAtLabels(lookedAt: readonly string[], nothing: string): readonly string[] {
  return lookedAt.length === 0 ? [nothing] : lookedAt;
}

/** Whole seconds in the locale's own short unit and spacing (CLDR via Intl), never a hard-coded "s". */
export function durationWords(seconds: number, locale: string): string {
  return unitFormat(locale, {
    unit: 'second',
    unitDisplay: 'short',
    maximumFractionDigits: 0,
  }).format(Math.floor(seconds));
}

export function showsWorking(elapsed: number): boolean {
  return elapsed >= WORKING_FROM_S;
}

/** One action per area in a paragraph or list item, in the order first named; the parser has already left an area the navigation does not show as plain words. */
export function areaActions(parts: readonly AnswerPart<EventPlace>[]): EventPlace[] {
  return [...new Set(parts.flatMap((part) => (part.kind === 'area' ? [part.area] : [])))];
}

/** A paragraph as one plain text: a link keeps its words, a guest reads as their name. */
export function partsWords(
  parts: readonly AnswerPart<EventPlace>[],
  names: Readonly<Record<string, string>>,
  unseen: string,
): string {
  return parts
    .map((part) => (part.kind === 'guest' ? (names[part.ref] ?? unseen) : part.text))
    .join('');
}

/** A finished answer read out once, never word by word: its words, then Looked at. */
export function spokenAnswer(
  turn: AssistantTurn,
  scope: AnswerLinkScope<EventPlace>,
  words: { unseen: string; lookedAt: string; nothing: string },
): string {
  const said = answerSpokenText(answerBlocks(turn.answer, scope), turn.names, words.unseen);

  return `${said} ${words.lookedAt} ${lookedAtLabels(turn.lookedAt, words.nothing).join(', ')}`;
}

export type AssistantForm = 'sheet' | 'panel';

export function formOf(kind: 'phone' | 'tabletPortrait' | 'tabletLandscape'): AssistantForm {
  return kind === 'tabletLandscape' ? 'panel' : 'sheet';
}

const PREFIX = 'assistant.conversation.';

export function conversationKey(userId: string, eventId: string): string {
  return `${PREFIX}${userId}:${eventId}`;
}

export function isConversationKey(key: string): boolean {
  return key.startsWith(PREFIX);
}

/** A kept conversation as stored, or null for one that does not read, which starts afresh as Start again would. */
export function readConversation(raw: string | null): Conversation | null {
  if (raw == null) return null;
  let kept: unknown;
  try {
    kept = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof kept !== 'object' || kept == null) return null;
  const { sessionId, turns } = kept as { sessionId?: unknown; turns?: unknown };
  if (typeof sessionId !== 'string' || !Array.isArray(turns)) return null;

  return { sessionId, turns: turns.filter(isTurn) };
}

function isTurn(value: unknown): value is AssistantTurn {
  if (typeof value !== 'object' || value == null) return false;
  const turn = value as Record<string, unknown>;

  return (
    typeof turn.question === 'string' &&
    typeof turn.answer === 'string' &&
    Array.isArray(turn.lookedAt) &&
    turn.lookedAt.every((label) => typeof label === 'string') &&
    typeof turn.names === 'object' &&
    turn.names != null
  );
}
