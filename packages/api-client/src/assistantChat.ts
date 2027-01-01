import type { ShownCondition } from './guestMessages.ts';

/** One message of a conversation as the chat takes it back: the person's question, or the assistant's answer as it was written, guest references and all (sc-3984). */
export interface AssistantMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantAsk {
  /** An `AssistantContext` case in services/api. */
  context: string;
  messages: readonly AssistantMessage[];
  resources: readonly string[];
  sessionId: string;
  /** The uploaded file a `floor_plan` turn is about, as the upload named it (sc-3996). */
  floorPlan?: string;
}

/** A chat's answer (AssistantController): `lookedAt` is exactly what the server read for the turn, and `references` names each guest reference that resolves for this person. */
export interface AssistantAnswer {
  text: string;
  lookedAt: readonly string[];
  references: Readonly<Record<string, { guestId: string; name: string }>>;
  interactionId: string;
  /** A tool the model asked for: the client runs it on the tools route, never the chat (sc-79). */
  toolCall: AssistantToolCall | null;
}

export interface AssistantToolCall {
  name: string;
  args: Readonly<Record<string, unknown>>;
  callId: string;
}

function asToolCall(raw: unknown): AssistantToolCall | null | undefined {
  if (raw == null) return null;
  if (typeof raw !== 'object') return undefined;
  const { name, args, callId } = raw as Record<string, unknown>;
  if (typeof name !== 'string' || typeof callId !== 'string') return undefined;
  if (args != null && typeof args !== 'object') return undefined;

  return { name, args: (args ?? {}) as Record<string, unknown>, callId };
}

type Guests = Record<string, { guestId: string; name: string }>;

function guestsOf(references: object): Guests | null {
  const named: Guests = {};
  for (const [reference, guest] of Object.entries(references)) {
    if (typeof guest !== 'object' || guest == null) return null;
    const { guestId, name } = guest as Record<string, unknown>;
    if (typeof guestId !== 'string' || typeof name !== 'string') return null;
    named[reference] = { guestId, name };
  }

  return named;
}

export function asAssistantAnswer(raw: unknown): AssistantAnswer | null {
  if (typeof raw !== 'object' || raw == null) return null;
  const data = (raw as Record<string, unknown>).data;
  if (typeof data !== 'object' || data == null) return null;
  const { text, lookedAt, references, interactionId } = data as Record<string, unknown>;
  const toolCall = asToolCall((data as Record<string, unknown>).toolCall);

  if (
    !(typeof text === 'string' || text == null) ||
    !Array.isArray(lookedAt) ||
    !lookedAt.every((label) => typeof label === 'string') ||
    typeof references !== 'object' ||
    references == null ||
    typeof interactionId !== 'string' ||
    toolCall === undefined
  ) {
    return null;
  }

  const named = guestsOf(references);
  if (named == null) return null;

  return {
    text: text ?? '',
    lookedAt: lookedAt as string[],
    references: named,
    interactionId,
    toolCall,
  };
}

/** The meter's `written()` (Drafting in services/api): `unlimited` where the plan has no cap; `backOn` only while drafting is off. */
export interface AssistantDrafting {
  on: boolean;
  includedLeft: number | 'unlimited';
  includedTotal: number | 'unlimited';
  creditsPerDraft: number;
  creditsLeft: number;
  backOn: string | null;
}

export interface AssistantTools {
  tools: readonly string[];
  drafting: AssistantDrafting;
}

const countOr = (raw: unknown): number | 'unlimited' | null =>
  raw === 'unlimited' || typeof raw === 'number' ? raw : null;

export function asAssistantTools(raw: unknown): AssistantTools | null {
  if (typeof raw !== 'object' || raw == null) return null;
  const data = (raw as Record<string, unknown>).data;
  if (typeof data !== 'object' || data == null) return null;
  const { tools, drafting } = data as Record<string, unknown>;
  if (!Array.isArray(tools) || typeof drafting !== 'object' || drafting == null) return null;
  const meter = drafting as Record<string, unknown>;
  const includedLeft = countOr(meter.includedLeft);
  const includedTotal = countOr(meter.includedTotal);
  if (
    typeof meter.on !== 'boolean' ||
    includedLeft == null ||
    includedTotal == null ||
    typeof meter.creditsPerDraft !== 'number' ||
    typeof meter.creditsLeft !== 'number'
  )
    return null;

  return {
    tools: tools.flatMap((tool: unknown) =>
      typeof tool === 'object' &&
      tool != null &&
      typeof (tool as { name?: unknown }).name === 'string'
        ? [(tool as { name: string }).name]
        : [],
    ),
    drafting: {
      on: meter.on,
      includedLeft,
      includedTotal,
      creditsPerDraft: meter.creditsPerDraft,
      creditsLeft: meter.creditsLeft,
      backOn: typeof meter.backOn === 'string' ? meter.backOn : null,
    },
  };
}

export interface AssistantToolRun {
  sessionId: string;
  callId: string;
  name: string;
  args: Readonly<Record<string, unknown>>;
}

/** sc-3985's outcomes for a delivered proposal. */
export type ProposalOutcome = 'accepted' | 'partly_accepted' | 'discarded' | 'stale_refused';

/** Seats the assistant proposed at one table, sent back with the table's stamp from the proposal. */
export interface AssistantSeatsTable {
  tableId: string;
  stamp: string;
  seats: readonly { guestId: string; seat: number }[];
}

/** The tool that drafts a message for Messages (sc-3994): nothing is sent, scheduled or saved by it. */
export const MESSAGE_TOOL = 'propose_message';

/** A drafted message as the server checked it: the composer's audience, counted by the server, and a Subject and Message holding only Insert's tokens. */
export interface DraftedMessage {
  conditions: ShownCondition[];
  count: number;
  subject: string;
  message: string;
}

/** What `propose_message` answers: the draft, or the reason it was left out whole, worded in the request's language. */
export type MessageProposal =
  { kind: 'draft'; draft: DraftedMessage } | { kind: 'leftOut'; reason: string };

function shownCondition(raw: unknown): ShownCondition | null {
  if (typeof raw !== 'object' || raw == null) return null;
  const { type, groupId, group } = raw as Record<string, unknown>;
  if (typeof type !== 'string') return null;
  if (type !== 'inGroup') return { type } as ShownCondition;
  if (!(groupId == null || typeof groupId === 'string')) return null;
  const named =
    typeof group === 'object' &&
    group != null &&
    typeof (group as { name?: unknown }).name === 'string'
      ? {
          name: (group as { name: string }).name,
          deleted: (group as { deleted?: unknown }).deleted === true,
        }
      : null;

  return { type: 'inGroup', groupId: groupId ?? null, group: named };
}

/** A `propose_message` result; a shape this client does not know reads as left out, so nothing unchecked reaches New message. */
export function asMessageProposal(raw: unknown): MessageProposal {
  const result = typeof raw === 'object' && raw != null ? (raw as Record<string, unknown>) : {};
  const part = Array.isArray(result.parts) ? (result.parts[0] as unknown) : undefined;
  const out = Array.isArray(result.leftOut) ? (result.leftOut[0] as unknown) : undefined;
  const reason =
    typeof out === 'object' &&
    out != null &&
    typeof (out as { reason?: unknown }).reason === 'string'
      ? (out as { reason: string }).reason
      : '';

  if (typeof part !== 'object' || part == null) return { kind: 'leftOut', reason };
  const { conditions, count, subject, message } = part as Record<string, unknown>;
  const shown = Array.isArray(conditions) ? conditions.map(shownCondition) : null;

  if (
    shown == null ||
    shown.some((one) => one == null) ||
    typeof count !== 'number' ||
    typeof subject !== 'string' ||
    typeof message !== 'string'
  )
    return { kind: 'leftOut', reason };

  return {
    kind: 'draft',
    draft: { conditions: shown as ShownCondition[], count, subject, message },
  };
}

/** The stream ended without `done`: a dropped connection, never resumed half-way (sc-3988). */
export class AssistantCutOff extends Error {
  constructor() {
    super('The answer was cut off.');
    this.name = 'AssistantCutOff';
  }
}

interface StreamedEvent {
  name: string;
  data: Record<string, unknown>;
}

function eventOf(frame: string): StreamedEvent | null {
  let name = 'message';
  const data: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith('event:')) name = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
  }
  if (data.length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(data.join('\n'));
    return typeof parsed === 'object' && parsed != null
      ? { name, data: parsed as Record<string, unknown> }
      : null;
  } catch {
    return null;
  }
}

async function* eventsOf(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamedEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  try {
    for (;;) {
      const { done, value } = await reader.read().catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        throw new AssistantCutOff();
      });
      if (done) return;
      buffered += decoder.decode(value, { stream: true }).replace(/\r\n?/g, '\n');
      let end = buffered.indexOf('\n\n');
      while (end >= 0) {
        const event = eventOf(buffered.slice(0, end));
        buffered = buffered.slice(end + 2);
        if (event != null) yield event;
        end = buffered.indexOf('\n\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/** An `error` event is thrown as `failed` makes it; a stream that ends without `done` as AssistantCutOff (sc-3988). */
export async function readAssistantStream(
  body: ReadableStream<Uint8Array>,
  onText: (fragment: string, references: Readonly<Guests>) => void,
  failed: (problem: Record<string, unknown>) => Error,
): Promise<AssistantAnswer> {
  let written = '';
  let lookedAt: unknown = [];
  let toolCall: unknown = null;
  for await (const event of eventsOf(body)) {
    if (event.name === 'text' && typeof event.data.text === 'string') {
      const { text, references } = event.data;
      written += text;
      onText(
        text,
        (typeof references === 'object' && references != null ? guestsOf(references) : null) ?? {},
      );
    } else if (event.name === 'proposal') {
      toolCall = event.data.toolCall;
    } else if (event.name === 'looked_at') {
      lookedAt = event.data.lookedAt;
    } else if (event.name === 'error') {
      throw failed(event.data);
    } else if (event.name === 'done') {
      const answer = asAssistantAnswer({
        data: { ...event.data, text: event.data.text ?? written, lookedAt, toolCall },
      });
      if (answer == null) {
        throw new Error(
          'The API streamed /api/assistant/events/{id}/chat in a shape this client does not know. Check AssistantController in services/api.',
        );
      }
      return answer;
    }
  }

  throw new AssistantCutOff();
}

/** One part of `propose_event`'s checked answer (sc-31233). */
export interface ProposedEventPart {
  field: string;
  value: string;
  noteId: string;
  writtenAt: string;
  quote: string;
}

export interface ProposedEvent {
  parts: ProposedEventPart[];
  notesRead: number;
  notesNotRead: number;
  stillToSettle: string[];
}

export function asProposedEvent(raw: unknown): ProposedEvent | null {
  if (typeof raw !== 'object' || raw == null) return null;
  const data = (raw as Record<string, unknown>).data;
  if (typeof data !== 'object' || data == null) return null;
  const result = (data as Record<string, unknown>).result;
  if (typeof result !== 'object' || result == null) return null;
  const { parts, about } = result as Record<string, unknown>;
  if (!Array.isArray(parts) || typeof about !== 'object' || about == null) return null;
  const { notesRead, notesNotRead, stillToSettle } = about as Record<string, unknown>;
  const text = (one: Record<string, unknown>, key: string) =>
    typeof one[key] === 'string' ? (one[key] as string) : null;
  const read: ProposedEventPart[] = [];
  for (const part of parts) {
    if (typeof part !== 'object' || part == null) return null;
    const one = part as Record<string, unknown>;
    const [field, value, noteId, writtenAt, quote] = [
      'field',
      'value',
      'noteId',
      'writtenAt',
      'quote',
    ].map((key) => text(one, key));
    if (field == null || value == null || noteId == null || writtenAt == null || quote == null)
      return null;
    read.push({ field, value, noteId, writtenAt, quote });
  }
  if (
    typeof notesRead !== 'number' ||
    typeof notesNotRead !== 'number' ||
    !Array.isArray(stillToSettle) ||
    !stillToSettle.every((one) => typeof one === 'string')
  )
    return null;

  return { parts: read, notesRead, notesNotRead, stillToSettle: stillToSettle as string[] };
}
