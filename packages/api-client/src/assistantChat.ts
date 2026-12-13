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
}

/** A chat's answer (AssistantController): `lookedAt` is exactly what the server read for the turn, and `references` names each guest reference that resolves for this person. */
export interface AssistantAnswer {
  text: string;
  lookedAt: readonly string[];
  references: Readonly<Record<string, { guestId: string; name: string }>>;
  interactionId: string;
}

export function asAssistantAnswer(raw: unknown): AssistantAnswer | null {
  if (typeof raw !== 'object' || raw == null) return null;
  const data = (raw as Record<string, unknown>).data;
  if (typeof data !== 'object' || data == null) return null;
  const { text, lookedAt, references, interactionId } = data as Record<string, unknown>;

  if (
    !(typeof text === 'string' || text == null) ||
    !Array.isArray(lookedAt) ||
    !lookedAt.every((label) => typeof label === 'string') ||
    typeof references !== 'object' ||
    references == null ||
    typeof interactionId !== 'string'
  ) {
    return null;
  }

  const named: Record<string, { guestId: string; name: string }> = {};
  for (const [reference, guest] of Object.entries(references)) {
    if (typeof guest !== 'object' || guest == null) return null;
    const { guestId, name } = guest as Record<string, unknown>;
    if (typeof guestId !== 'string' || typeof name !== 'string') return null;
    named[reference] = { guestId, name };
  }

  return { text: text ?? '', lookedAt: lookedAt as string[], references: named, interactionId };
}

/** A chat's answer that asked for a tool, with the call to make (sc-79). */
export interface AssistantToolCall {
  name: string;
  args: Readonly<Record<string, unknown>>;
  callId: string;
}

export function asAssistantToolCall(raw: unknown): AssistantToolCall | null {
  if (typeof raw !== 'object' || raw == null) return null;
  const data = (raw as Record<string, unknown>).data;
  if (typeof data !== 'object' || data == null) return null;
  const call = (data as Record<string, unknown>).toolCall;
  if (typeof call !== 'object' || call == null) return null;
  const { name, args, callId } = call as Record<string, unknown>;
  if (
    typeof name !== 'string' ||
    typeof callId !== 'string' ||
    typeof args !== 'object' ||
    args == null
  )
    return null;

  return { name, args: args as Record<string, unknown>, callId };
}

/** sc-3989's numbers on a tools list: `includedTotal` null is a plan with no cap. */
export interface AssistantDrafting {
  on: boolean;
  includedLeft: number | null;
  includedTotal: number | null;
  creditsPerDraft: number;
  creditsLeft: number;
}

export function asAssistantDrafting(raw: unknown): AssistantDrafting | null {
  if (typeof raw !== 'object' || raw == null) return null;
  const data = (raw as Record<string, unknown>).data;
  if (typeof data !== 'object' || data == null) return null;
  const drafting = (data as Record<string, unknown>).drafting;
  if (typeof drafting !== 'object' || drafting == null) return null;
  const { on, includedLeft, includedTotal, creditsPerDraft, creditsLeft } = drafting as Record<
    string,
    unknown
  >;
  const count = (value: unknown) =>
    value === 'unlimited' ? null : typeof value === 'number' ? value : undefined;
  const left = count(includedLeft);
  const total = count(includedTotal);
  if (
    typeof on !== 'boolean' ||
    left === undefined ||
    total === undefined ||
    typeof creditsPerDraft !== 'number' ||
    typeof creditsLeft !== 'number'
  )
    return null;

  return { on, includedLeft: left, includedTotal: total, creditsPerDraft, creditsLeft };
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
