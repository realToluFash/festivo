import { ApiError, type UntoldChange } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { failedSend, sheetParts } from './tellGuests.ts';

const item = (kind: UntoldChange['kind'], line = kind): UntoldChange => ({ kind, guests: 1, line });

function refusal(status: number, members: Record<string, unknown> = {}): ApiError {
  return new ApiError({ type: 'https://soirely.com/errors/x', title: 'x', status, ...members });
}

describe('sheetParts', () => {
  it('gives one audience line when every change goes to the same guests', () => {
    expect(sheetParts([item('startTime'), item('venue')])).toEqual({
      who: 'tellGuests.whoChange',
      parts: [
        { item: 'tellGuests.item.startTime', line: 'startTime', who: null },
        { item: 'tellGuests.item.venue', line: 'venue', who: null },
      ],
    });
  });

  it('puts each change under its item with its own audience when they differ', () => {
    expect(sheetParts([item('venue'), item('calledOff')]).parts).toEqual([
      { item: 'tellGuests.item.venue', line: 'venue', who: 'tellGuests.whoChange' },
      { item: 'tellGuests.item.calledOff', line: 'calledOff', who: 'tellGuests.whoEveryone' },
    ]);
  });
});

describe('failedSend', () => {
  it('says nothing was sent only when it knows', () => {
    expect(failedSend(new TypeError('fetch'), false)).toBe('failOffline');
    expect(failedSend(new TypeError('fetch'), true)).toBe('failUnconfirmed');
    expect(failedSend(refusal(502), true)).toBe('failUnconfirmed');
  });

  it('names each refusal', () => {
    expect(failedSend(refusal(403), true)).toBe('failRole');
    expect(failedSend(refusal(404), true)).toBe('failDeleted');
    expect(failedSend(refusal(409, { phase: 'draft' }), true)).toBe('failDraft');
    expect(failedSend(refusal(409, { phase: 'finished' }), true)).toBe('failFinished');
    expect(failedSend(refusal(422), true)).toBe('failRefused');
  });
});
