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

  const named = guestsOf(references);
  if (named == null) return null;

  return { text: text ?? '', lookedAt: lookedAt as string[], references: named, interactionId };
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
  for await (const event of eventsOf(body)) {
    if (event.name === 'text' && typeof event.data.text === 'string') {
      const { text, references } = event.data;
      written += text;
      onText(
        text,
        (typeof references === 'object' && references != null ? guestsOf(references) : null) ?? {},
      );
    } else if (event.name === 'looked_at') {
      lookedAt = event.data.lookedAt;
    } else if (event.name === 'error') {
      throw failed(event.data);
    } else if (event.name === 'done') {
      const answer = asAssistantAnswer({
        data: { ...event.data, text: event.data.text ?? written, lookedAt },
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
