import { describe, expect, it } from 'vitest';

import { AssistantCutOff, readAssistantStream } from './assistantChat.ts';

function served(events: [string, unknown][]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const [name, data] of events) {
        controller.enqueue(
          new TextEncoder().encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      }
      controller.close();
    },
  });
}

const failed = (problem: Record<string, unknown>) => new Error(JSON.stringify(problem));

describe('the streamed answer (sc-3988)', () => {
  it('keeps the proposal event’s call on the answer built at done', async () => {
    const toolCall = { name: 'propose_seats', callId: 'c1', args: { eventId: 'e1', tables: [] } };

    const answer = await readAssistantStream(
      served([
        ['proposal', { toolCall }],
        ['looked_at', { lookedAt: ['the seating plan: 2 tables'], resources: [] }],
        ['usage', { tokens: 12 }],
        ['done', { text: '', references: {}, interactionId: 'i1' }],
      ]),
      () => {},
      failed,
    );

    expect(answer.toolCall).toEqual(toolCall);
    expect(answer.lookedAt).toEqual(['the seating plan: 2 tables']);
  });

  it('answers with no call when no proposal was streamed', async () => {
    const fragments: string[] = [];

    const answer = await readAssistantStream(
      served([
        ['text', { text: 'Two tables ', references: {} }],
        ['text', { text: 'are full.', references: {} }],
        ['looked_at', { lookedAt: [], resources: [] }],
        ['usage', {}],
        ['done', { text: 'Two tables are full.', references: {}, interactionId: 'i2' }],
      ]),
      (fragment) => fragments.push(fragment),
      failed,
    );

    expect(fragments).toEqual(['Two tables ', 'are full.']);
    expect(answer).toMatchObject({ text: 'Two tables are full.', toolCall: null });
  });

  it('passes over an event it does not name, and goes on writing (sc-160678)', async () => {
    const fragments: string[] = [];

    const answer = await readAssistantStream(
      served([
        ['text', { text: 'One ', references: {} }],
        ['thinking', { text: 'ignored' }],
        ['text', { text: 'table.', references: {} }],
        ['done', { references: {}, interactionId: 'i3' }],
      ]),
      (fragment) => fragments.push(fragment),
      failed,
    );

    expect(fragments).toEqual(['One ', 'table.']);
    expect(answer.text).toBe('One table.');
  });

  it('is cut off when the stream ends before done', async () => {
    await expect(
      readAssistantStream(served([['text', { text: 'One ', references: {} }]]), () => {}, failed),
    ).rejects.toBeInstanceOf(AssistantCutOff);
  });
});
