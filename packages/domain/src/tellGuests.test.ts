import { ApiError, type UntoldChange } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { tellSendFailed, tellSheetParts } from './tellGuests.ts';

const item = (kind: UntoldChange['kind'], line = kind): UntoldChange => ({ kind, guests: 1, line });

function refusal(status: number, members: Record<string, unknown> = {}): ApiError {
  return new ApiError({ type: 'https://soirely.com/errors/x', title: 'x', status, ...members });
}

describe('tellSheetParts', () => {
  it('gives one audience line when every change goes to the same guests', () => {
    expect(tellSheetParts([item('startTime'), item('venue')])).toEqual({
      who: 'tellGuests.whoChange',
      parts: [
        { item: 'tellGuests.item.startTime', line: 'startTime', who: null },
        { item: 'tellGuests.item.venue', line: 'venue', who: null },
      ],
    });
  });

  it('puts each change under its item with its own audience when they differ', () => {
    expect(tellSheetParts([item('venue'), item('calledOff')]).parts).toEqual([
      { item: 'tellGuests.item.venue', line: 'venue', who: 'tellGuests.whoChange' },
      { item: 'tellGuests.item.calledOff', line: 'calledOff', who: 'tellGuests.whoEveryone' },
    ]);
  });
});

describe('tellSendFailed', () => {
  it('says nothing was sent only when it knows', () => {
    expect(tellSendFailed(new TypeError('fetch'), false)).toBe('failOffline');
    expect(tellSendFailed(new TypeError('fetch'), true)).toBe('failUnconfirmed');
    expect(tellSendFailed(refusal(502), true)).toBe('failUnconfirmed');
  });

  it('names each refusal', () => {
    expect(tellSendFailed(refusal(403), true)).toBe('failRole');
    expect(tellSendFailed(refusal(404), true)).toBe('failDeleted');
    expect(tellSendFailed(refusal(409, { phase: 'draft' }), true)).toBe('failDraft');
    expect(tellSendFailed(refusal(409, { phase: 'finished' }), true)).toBe('failFinished');
    expect(tellSendFailed(refusal(422), true)).toBe('failRefused');
  });
});
