import { describe, expect, it } from 'vitest';

import {
  blankDraft,
  bubbleHeld,
  linesUnder,
  composerFollowOf,
  draftLine,
  type Messages,
  ownThreads,
  reduce,
  sameOpen,
  sectionsOf,
  sendingReach,
  startOf,
} from './MessagesModel.ts';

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

  it('keeps the row selected while it sends and after its read lands (#180445)', () => {
    const m = startOf('sentListFirst', true);

    expect(sameOpen(m, row)).toBe(true);
    expect(sameOpen(ticks(m, 3), row)).toBe(true);
  });

  it('lists a New pressed after the read lands as a draft being written, not as sent', () => {
    const m = reduce(ticks(startOf('sentListFirst', true), 3), { type: 'newMessage' });

    expect(m.draft?.step).toBe('write');
    expect(sectionsOf(m).done).not.toContainEqual({ kind: 'draft', id: m.thread?.id });
    expect(ownThreads(m).find((one) => one.id === m.thread?.id)?.draft.step).toBe('write');
    expect(sectionsOf(m).done).toContainEqual(row);
  });
});

describe('the demo reads as the product does (#184006)', () => {
  it('starts the Done row with who it went to, then how far it got', () => {
    const m = startOf('sentListFirst', true);

    expect(draftLine(ownThreads(m)[0]?.draft ?? blankDraft())).toBe('To Coming · Reached 94 of 96');
  });

  it('keeps the bubble to its time until the read lands, then says it is on their page', () => {
    const m = startOf('sentListFirst', true);
    const landed = ticks(m, 3);

    expect(m.draft && bubbleHeld(m, m.draft)).toBe(true);
    expect(landed.draft && bubbleHeld(landed, landed.draft)).toBe(false);
  });

  it('says only Sending… under the bubble until the read lands, with no queued line (#186714)', () => {
    const m = startOf('sentListFirst', true);
    const held = m.draft != null && bubbleHeld(m, m.draft);

    expect(m.draft && linesUnder(m.draft, true, held)).toEqual([{ kind: 'sending' }]);
  });

  it('counts nothing reached beside Sending… until the read lands (#186714)', () => {
    const m = startOf('sentListFirst', true);
    const { listSent: _listed, ...other } = m;

    expect(m.draft && sendingReach(m, m.draft)).toBeUndefined();
    expect(other.draft && sendingReach(other, other.draft)).toEqual({
      soFar: expect.any(Number),
      of: 96,
    });
  });

  it('holds nothing back for a New the list has not yet put in Done', () => {
    const { listSent: _listed, ...other } = startOf('sentListFirst', true);

    expect(other.draft && bubbleHeld(other, other.draft)).toBe(false);
  });

  it('gives the composer the count a follow-up goes to while sending and once sent', () => {
    const m = startOf('sentListFirst', true);
    const landed = ticks(m, 3);

    expect(composerFollowOf(m.draft ?? blankDraft())).toBe(96);
    expect(composerFollowOf(landed.draft ?? blankDraft())).toBe(96);
    expect(composerFollowOf(blankDraft())).toBeUndefined();
  });
});
