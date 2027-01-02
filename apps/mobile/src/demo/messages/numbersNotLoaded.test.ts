import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { chosenAudience } from './ToAudience.ts';
import { type Messages, reduce, startOf } from './MessagesModel.ts';
import { bandTried, connectionBack, connectionFoundNext, type Previewing } from './PreviewModel.ts';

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

  it('shows the Offline band, which stays through Try again and into a follow-up (qa3 #201152)', () => {
    const m = start();
    expect(m.preview?.offline).toEqual({ unanswered: 0, back: false });

    const tried = reduce(m, { type: 'previewing', previewing: bandTried(m.preview!) });
    expect(tried.preview?.offline?.unanswered).toBe(1);
    expect(lost(tried)).toBe(1);
    expect(reduce(tried, { type: 'followUp', base: 'parking' }).preview?.offline).toBeDefined();
  });

  it.each([
    ['comes back by itself', connectionBack],
    ['is found by Try again', (now: Previewing) => bandTried(connectionFoundNext(now))],
  ])('opens the check without the line once the connection %s in Preview', (_how, found) => {
    const preview = reduce(start(), { type: 'preview' });
    expect(preview.draft).toMatchObject({ step: 'preview', numbersLost: 1 });

    const back = reduce(preview, { type: 'previewing', previewing: found(preview.preview!) });
    expect(back.preview?.offline).toBeUndefined();

    const check = reduce(back, { type: 'send' });
    expect(check.draft?.step).toBe('check');
    expect(lost(check)).toBeUndefined();
  });

  it('opens the check without the line after a Send refused from a preview that failed', () => {
    const refused = reduce(startOf('previewFailed', false), { type: 'send' });
    expect(refused.draft).toMatchObject({ step: 'write', numbersLost: 1 });

    const back = reduce(refused, {
      type: 'previewing',
      previewing: connectionBack(refused.preview!),
    });
    const check = reduce(back, { type: 'send' });
    expect(check.draft?.step).toBe('check');
    expect(lost(check)).toBeUndefined();
  });

  it('says it in the foot, above the composer and outside the height the Subject opens by', () => {
    const conversation = readFileSync(join('src', 'demo', 'messages', 'Conversation.tsx'), 'utf8');

    expect(conversation).toMatch(
      /<RefusedLine key=\{draft\.numbersLost\} words=\{W\.figuresFailed\} \/>\s+<\/View>\s+\)\}\s+<ToRefusedAtSend draft=\{draft\} \/>\s+<NewComposer/u,
    );
  });
});
