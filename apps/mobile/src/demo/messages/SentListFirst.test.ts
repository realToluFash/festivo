import { describe, expect, it } from 'vitest';

import { type Messages, ownThreads, reduce, sectionsOf, startOf } from './MessagesModel.ts';

const row = { kind: 'draft', id: 'new-1' } as const;

function ticks(m: Messages, n: number): Messages {
  return Array.from({ length: n }).reduce<Messages>((one) => reduce(one, { type: 'tick' }), m);
}

describe('the list reads New as sent before its conversation does (sc-176552, #180432)', () => {
  it('puts the row in Done while the open conversation is still sending, its subject and To kept', () => {
    const m = startOf('sentListFirst', true);

    expect(sectionsOf(m).done).toContainEqual(row);
    expect(sectionsOf(m).top).not.toContainEqual(row);
    expect(m.open).toEqual({ kind: 'draft' });
    expect(m.draft?.step).toBe('sending');
    expect(m.draft?.subject.trim()).not.toBe('');
    expect(m.draft?.to).toBe('coming');
    expect(ownThreads(m)[0]?.draft.step).toBe('sent');
  });

  it('lands the conversation as sent once its read arrives, the row staying in Done', () => {
    const m = ticks(startOf('sentListFirst', true), 3);

    expect(m.draft?.step).toBe('sent');
    expect(sectionsOf(m).done).toContainEqual(row);
  });
});
