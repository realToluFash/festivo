import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { chosenAudience } from './ToAudience.ts';
import { type Messages, reduce, startOf } from './MessagesModel.ts';

const start = () => startOf('numbersNotLoaded', false);
const lost = (m: Messages) => m.draft?.numbersLost;

describe('Send with no connection to load the check’s numbers (sc-199878, dev2 #200907)', () => {
  it('opens refused, on the composer, with the words kept', () => {
    expect(start().draft).toMatchObject({ step: 'write', numbersLost: 1 });
    expect(start().draft?.body).toBe(startOf('write', false).draft?.body);
  });

  it('refuses every Send afresh, and never opens the check', () => {
    const again = reduce(start(), { type: 'send' });

    expect(lost(again)).toBe(2);
    expect(again.draft?.step).toBe('write');
  });

  it('takes the line down as the message, its audience or its channels change', () => {
    expect(lost(reduce(start(), { type: 'subject', text: 'Parking' }))).toBeUndefined();
    expect(lost(reduce(start(), { type: 'body', text: 'Use the north gate.' }))).toBeUndefined();
    expect(
      lost(reduce(start(), { type: 'audience', audience: chosenAudience([]) })),
    ).toBeUndefined();
    expect(lost(reduce(start(), { type: 'channel', key: 'sms' }))).toBeUndefined();
  });

  it.each(['parking', 'change'] as const)('refuses a follow-up to %s the same way', (base) => {
    const typed = reduce(reduce(start(), { type: 'followUp', base }), {
      type: 'body',
      text: 'The car park opens at 17:30.',
    });
    expect(typed.thread?.base).toBe(base);
    expect(lost(typed)).toBeUndefined();

    expect(reduce(typed, { type: 'send' }).draft).toMatchObject({
      step: 'write',
      numbersLost: 1,
      body: 'The car park opens at 17:30.',
    });
  });

  it('says it in the foot, above the composer and outside the height the Subject opens by', () => {
    const conversation = readFileSync(join('src', 'demo', 'messages', 'Conversation.tsx'), 'utf8');

    expect(conversation).toMatch(
      /<RefusedLine key=\{draft\.numbersLost\} words=\{W\.figuresFailed\} \/>\s+<\/View>\s+\)\}\s+<NewComposer/u,
    );
  });
});
