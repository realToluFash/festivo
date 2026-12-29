import { describe, expect, it } from 'vitest';

import {
  ANSWER_SECONDS,
  type Action,
  type Messages,
  reduce,
  sampleDraft,
  startOf,
} from './MessagesModel.ts';
import { FOLLOW_UP } from './MessagesSample.ts';
import { W } from './MessagesWords.ts';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);
const ticks = (count: number): Action[] =>
  Array.from({ length: count }, (): Action => ({ type: 'tick' }));

/** Send, Send to N people, Cancel, and Soirely's answer: the phone's screen then raises the banner. */
function cancelledOnPhone(m: Messages): Messages {
  const back = run(
    m,
    { type: 'send' },
    { type: 'confirm' },
    ...ticks(ANSWER_SECONDS),
    { type: 'cancelCountdown' },
    ...ticks(ANSWER_SECONDS),
  );
  expect(back.draft).toMatchObject({ step: 'write', cancelled: true });

  return reduce(back, { type: 'told', words: W.cancelled });
}

describe('The next Send takes the phone’s Cancelled banner down (sc-170623)', () => {
  it('on New, at the press, before the check', () => {
    const m = cancelledOnPhone(startOf('write', false));
    const pressed = reduce(m, { type: 'send' });

    expect(pressed.told).toBeNull();
    expect(pressed.draft?.step).toBe('check');
  });

  it('on a follow-up, at the press', () => {
    const followUp = run(
      startOf('sent', false),
      { type: 'followUp', base: null },
      { type: 'body', text: FOLLOW_UP },
    );
    const pressed = reduce(cancelledOnPhone(followUp), { type: 'send' });

    expect(pressed.told).toBeNull();
    expect(pressed.thread?.earlier).toHaveLength(1);
    expect(pressed.draft?.step).toBe('check');
  });

  it('opens on the phone with the banner up, and Send takes it down', () => {
    const m = startOf('cancelled', false);
    expect(m.told).toBe(W.cancelled);

    expect(reduce(m, { type: 'send' }).told).toBeNull();
  });

  it('on a Send the box refuses, with the refusal kept', () => {
    const long = reduce(
      {
        ...startOf('cancelled', false),
        draft: { ...sampleDraft('write'), cancelled: true, subject: 'a'.repeat(151) },
      },
      { type: 'send' },
    );
    expect(long.told).toBeNull();
    expect(long.draft).toMatchObject({ step: 'write', over: ['subject'] });

    const nobody = startOf('previewNobody', false);
    const refused = reduce({ ...nobody, told: W.cancelled }, { type: 'send' });
    expect(refused.told).toBeNull();
    expect(refused.draft).toEqual(nobody.draft);
  });

  it('stays up when Send is pressed on a blank body', () => {
    const blank = run(startOf('cancelled', false), { type: 'body', text: '  ' }, { type: 'send' });

    expect(blank.told).toBe(W.cancelled);
    expect(blank.draft?.step).toBe('write');
  });

  it('on a Send refused by Soirely’s stop, with the refusal kept', () => {
    const stopped = startOf('messagesStopped', false);
    const refused = reduce({ ...stopped, told: W.cancelled }, { type: 'send' });

    expect(refused.told).toBeNull();
    expect(refused.draft?.step).toBe('write');
    expect(refused.stopRefusedIn).toBe('composer');
  });

  it('stays up while the host types', () => {
    const typed = run(
      startOf('cancelled', false),
      { type: 'body', text: 'One more line' },
      { type: 'subject', text: 'Parking' },
    );

    expect(typed.told).toBe(W.cancelled);
  });

  it('leaves the app’s other banners as they are', () => {
    const saved = { ...startOf('write', false), told: W.saved };

    expect(reduce(saved, { type: 'send' }).told).toBe(W.saved);
  });

  it('leaves the iPad as it was: no banner, and Send takes the cancelled line down', () => {
    const m = startOf('cancelled', true);
    expect(m.told).toBeNull();

    const pressed = reduce(m, { type: 'send' });
    expect(pressed.told).toBeNull();
    expect(pressed.draft?.step).toBe('check');
  });
});
