import { describe, expect, it } from 'vitest';

import { asMessageProposal } from './assistantChat.ts';

describe('asMessageProposal', () => {
  it('reads the draft with its conditions as the composer shows them and the server’s count', () => {
    expect(
      asMessageProposal({
        parts: [
          {
            eventId: 'e1',
            conditions: [
              { type: 'notReplied' },
              { type: 'inGroup', groupId: 'g1', group: { name: 'Family', deleted: false } },
            ],
            count: 61,
            subject: 'Can you come?',
            message: 'greeting, hello',
          },
        ],
        leftOut: [],
      }),
    ).toEqual({
      kind: 'draft',
      draft: {
        conditions: [
          { type: 'notReplied' },
          { type: 'inGroup', groupId: 'g1', group: { name: 'Family', deleted: false } },
        ],
        count: 61,
        subject: 'Can you come?',
        message: 'greeting, hello',
      },
    });
  });

  it('reads a draft left out whole with its reason', () => {
    expect(
      asMessageProposal({
        parts: [],
        leftOut: [{ part: { eventId: 'e1' }, reason: 'it was incomplete' }],
      }),
    ).toEqual({ kind: 'leftOut', reason: 'it was incomplete' });
  });

  it('reads a part in a shape it does not know as left out, so nothing unchecked is used', () => {
    expect(asMessageProposal({ parts: [{ conditions: [], subject: 'x' }], leftOut: [] })).toEqual({
      kind: 'leftOut',
      reason: '',
    });
    expect(asMessageProposal(null)).toEqual({ kind: 'leftOut', reason: '' });
  });
});
