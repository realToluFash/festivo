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
