import { describe, expect, it } from 'vitest';

import { firstRefused, refusalsOf } from './messagesArea.ts';

const all = { kind: 'all' } as const;

describe('refusalsOf', () => {
  it('refuses a blank message, spaces only included', () => {
    expect(refusalsOf(all, '', '  \n ')).toEqual({ message: 'enterMessage' });
  });

  it('holds the limits at 150 and 10,000, the ends trimmed, an emoji counted once', () => {
    expect(refusalsOf(all, ` ${'s'.repeat(150)} `, 'Hi')).toEqual({});
    expect(refusalsOf(all, 's'.repeat(151), 'Hi')).toEqual({ subject: 'subjectTooLong' });
    expect(refusalsOf(all, '👍'.repeat(150), 'Hi')).toEqual({});
    expect(refusalsOf(all, '', 'm'.repeat(10_000))).toEqual({});
    expect(refusalsOf(all, '', 'm'.repeat(10_001))).toEqual({ message: 'messageTooLong' });
  });

  it('refuses every failing field at once, focus going to the first in the form', () => {
    const refusals = refusalsOf({ kind: 'chosen', ids: [] }, 's'.repeat(151), '');

    expect(refusals).toEqual({
      who: 'chooseOne',
      subject: 'subjectTooLong',
      message: 'enterMessage',
    });
    expect(firstRefused(refusals)).toBe('who');
    expect(firstRefused({ message: 'enterMessage', subject: 'subjectTooLong' })).toBe('subject');
  });
});
