import { unitFormat } from './locales.ts';

/** The API's limit on one conversation, its turns and tool turns counted (AssistantController MAX_MESSAGES). */
export const MAX_MESSAGES = 200;

export const WORKING_FROM_S = 3;

/** sc-3988: a turn stopped or cut off keeps the text already shown, and no Looked at, which comes after the text. */
export type TurnEnd = 'stopped' | 'cutOff';

export interface AssistantTurn {
  question: string;
  /** As the model wrote it, guest references and all, so it goes back to the chat unchanged. */
  answer: string;
  lookedAt: readonly string[];
  names: Readonly<Record<string, string>>;
  end?: TurnEnd;
}

export interface Conversation {
  sessionId: string;
  turns: readonly AssistantTurn[];
}

export interface AssistantTalkMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantAnswerInput {
  text: string;
  lookedAt: readonly string[];
  references: Readonly<Record<string, { name: string }>>;
}

export interface AssistantRefusalInput {
  status: number;
  is: (code: string) => boolean;
  response?: { headers: { get: (name: string) => string | null } } | undefined;
}

export type Notice = 'busy' | 'busy429' | 'refused' | 'failed';

export type Refusal =
  { kind: 'off' } | { kind: 'unavailable' } | { kind: 'notice'; notice: Notice; holdMs: number };

export function turnOf(question: string, answer: AssistantAnswerInput): AssistantTurn {
  return {
    question,
    answer: answer.text,
    lookedAt: answer.lookedAt,
    names: Object.fromEntries(
      Object.entries(answer.references).map(([ref, guest]) => [ref, guest.name]),
    ),
  };
}

export function messagesOf(
  turns: readonly AssistantTurn[],
  question?: string,
): AssistantTalkMessage[] {
  return [
    ...turns.flatMap((turn): AssistantTalkMessage[] => [
      { role: 'user', content: turn.question },
      ...(turn.answer === '' ? [] : [{ role: 'assistant' as const, content: turn.answer }]),
    ]),
    ...(question == null ? [] : [{ role: 'user' as const, content: question }]),
  ];
}

export function isFull(turns: readonly AssistantTurn[]): boolean {
  return turns.length * 2 >= MAX_MESSAGES;
}

/** Only the latest turn, when it is cut off, offers Try again, and not while another is in progress or once the conversation is full (sc-160678). */
export function againAt(
  turns: readonly AssistantTurn[],
  at: number,
  pending: string | null,
  full: boolean,
): boolean {
  return at === turns.length - 1 && turns[at]?.end === 'cutOff' && pending == null && !full;
}

export function canAsk(text: string): boolean {
  return text.trim() !== '';
}

export function offersTryAgain(notice: Notice | null): boolean {
  return notice === 'busy' || notice === 'busy429' || notice === 'failed';
}

/** A notice raised by a cut-off turn's Try again offers none of its own: the turn's is how to ask again, so only one shows (sc-165763). */
export function noticeOffersTryAgain(notice: Notice | null, again: boolean): boolean {
  return !again && offersTryAgain(notice);
}

export function askable({
  typed,
  online,
  pending,
  notice,
  again = false,
  full,
}: {
  typed: string;
  online: boolean;
  pending: string | null;
  notice: Notice | null;
  again?: boolean;
  full: boolean;
}): boolean {
  return (
    canAsk(typed) && online && !full && pending == null && !noticeOffersTryAgain(notice, again)
  );
}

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

/** Typing over Busy, Refused or Could not answer clears it; a 429 stays until its Try again. */
export function noticeAfterTyping(notice: Notice | null): Notice | null {
  return notice === 'busy429' ? notice : null;
}

function isRefusal(error: unknown): error is AssistantRefusalInput {
  if (typeof error !== 'object' || error == null) return false;
  const refused = error as Partial<AssistantRefusalInput>;

  return typeof refused.status === 'number' && typeof refused.is === 'function';
}

/** How long a refusal's Retry-After asks to wait, in milliseconds (RFC 9110 §10.2.3): whole seconds or a date; none or unreadable is no wait. */
export function retryAfterMs(error: unknown, now = Date.now()): number {
  const header = isRefusal(error) ? (error.response?.headers.get('Retry-After') ?? null) : null;
  if (header == null || header.trim() === '') return 0;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(header);

  return Number.isNaN(at) ? 0 : Math.max(0, at - now);
}

/** A 429 is Busy held until Retry-After (RFC 6585 §4); a 500 or any error the AC does not name is Could not answer. */
export function refusalOf(error: unknown, now = Date.now()): Refusal {
  if (!isRefusal(error)) return { kind: 'notice', notice: 'failed', holdMs: 0 };
  if (error.is('assistant_not_offered') || error.is('assistant_off')) return { kind: 'off' };
  if (error.is('assistant_unavailable')) return { kind: 'unavailable' };
  if (error.status === 429)
    return { kind: 'notice', notice: 'busy429', holdMs: retryAfterMs(error, now) };
  if (error.is('assistant_busy')) return { kind: 'notice', notice: 'busy', holdMs: 0 };
  if (error.is('assistant_refused')) return { kind: 'notice', notice: 'refused', holdMs: 0 };

  return { kind: 'notice', notice: 'failed', holdMs: 0 };
}

/** Whole seconds in the locale's own short unit and spacing (CLDR via Intl), never a hard-coded "s". */
export function workingWords(seconds: number, locale: string): string {
  return unitFormat(locale, {
    unit: 'second',
    unitDisplay: 'short',
    maximumFractionDigits: 0,
  }).format(Math.floor(seconds));
}

export function showsWorking(elapsed: number): boolean {
  return elapsed >= WORKING_FROM_S;
}

/** Drafting's way back in Questions only: day and month, the year only when it is not this one. */
export function draftingBackWords(back: Date, today: Date, locale: string): string {
  const otherYear = back.getUTCFullYear() !== today.getUTCFullYear();

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(otherYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(back);
}

/** A kept conversation read back from the device; one that does not read is none, and a turn that does not is dropped. */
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

/** Overview asks in its own context (sc-3992). */
export const OVERVIEW_CONTEXT = 'overview';

/** What Overview's chat reads: the event in numbers, each resource only for whoever holds its permission, and never the guest list (sc-3992, sc-147479). */
export function overviewResources(eventId: string, permissions: readonly string[]): string[] {
  const at = `soirely://events/${eventId}`;
  const holds = (permission: string) => permissions.includes(permission);

  return [
    at,
    ...(holds('guests.read') ? [`${at}/guests/counts`] : []),
    ...(holds('seating.read') ? [`${at}/seating-numbers`] : []),
    `${at}/timeline`,
    ...(holds('messages.read') ? [`${at}/messages/counts`] : []),
    ...(holds('budget.read') ? [`${at}/budget/totals`] : []),
  ];
}
