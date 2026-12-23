import { describe, expect, it } from 'vitest';

import {
  ANSWER_SECONDS,
  type Action,
  GATES,
  type Messages,
  NOT_SCHEDULED_AT,
  reduce,
  sampleDraft,
  startOf,
} from './MessagesModel.ts';
import { FOLLOW_UP } from './MessagesSample.ts';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);
const ticks = (count: number): Action[] =>
  Array.from({ length: count }, (): Action => ({ type: 'tick' }));

/** The follow-up held at "Sending in 1…" while the Gates follow-up's check has just said Not sent. */
function failedWhileHeld(going: 'offline' | 'refused'): Messages {
  const m = startOf('cancelBesideNone', false);
  if (m.thread == null) throw new Error('no thread');

  return {
    ...m,
    thread: {
      ...m.thread,
      earlier: [
        ...m.thread.earlier,
        {
          ...sampleDraft('countdown'),
          subject: '',
          body: FOLLOW_UP,
          seconds: 1,
          answerIn: ANSWER_SECONDS,
        },
      ],
    },
    draft: { ...sampleDraft('check'), subject: '', body: GATES, going },
  };
}

describe('A follow-up that fails while a Cancel is held keeps its line (sc-178072)', () => {
  it('keeps the failure beside the cancelled line once the Cancel answers, words cancelled first', () => {
    const answered = run(failedWhileHeld('offline'), ...ticks(ANSWER_SECONDS));

    expect(answered.draft).toMatchObject({
      step: 'write',
      cancelled: true,
      body: `${FOLLOW_UP}\n\n${GATES}`,
      failedBeside: { why: 'offline' },
    });
  });

  it('keeps a refused Send as refused', () => {
    const answered = run(failedWhileHeld('refused'), ...ticks(ANSWER_SECONDS));

    expect(answered.draft?.failedBeside).toEqual({ why: 'refused' });
  });

  it('seeds the four failures, the Schedule ones with their time', () => {
    expect(startOf('cancelBesideSendOffline', true).draft?.failedBeside).toEqual({
      why: 'offline',
    });
    expect(startOf('cancelBesideSendRefused', true).draft?.failedBeside).toEqual({
      why: 'refused',
    });
    expect(startOf('cancelBesideScheduleOffline', false).draft?.failedBeside).toEqual({
      why: 'offline',
      at: NOT_SCHEDULED_AT,
    });
    expect(startOf('cancelBesideScheduleRefused', false).draft?.failedBeside).toEqual({
      why: 'refused',
      at: NOT_SCHEDULED_AT,
    });
  });

  it('takes the failure away when Send is pressed again', () => {
    const pressed = reduce(startOf('cancelBesideSendOffline', false), { type: 'send' });

    expect(pressed.draft?.step).toBe('check');
    expect(pressed.draft?.failedBeside).toBeUndefined();
  });

  it('takes it away when the box is emptied, and keeps it while words are typed', () => {
    const m = startOf('cancelBesideSendOffline', false);

    expect(reduce(m, { type: 'body', text: GATES }).draft?.failedBeside).toEqual({
      why: 'offline',
    });
    expect(reduce(m, { type: 'body', text: '' }).draft?.failedBeside).toBeUndefined();
  });

  it('Send then Change it leaves the cancelled line alone, as the cleared state seeds it', () => {
    const back = run(
      startOf('cancelBesideSendOffline', false),
      { type: 'send' },
      { type: 'changeIt' },
    );

    expect(back.draft).toMatchObject({ step: 'write', cancelled: true });
    expect(back.draft?.failedBeside).toBeUndefined();
    expect(startOf('cancelBesideCleared', false).draft).toMatchObject({
      step: 'write',
      cancelled: true,
      body: back.draft?.body,
    });
  });

  it('keeps the cancelled line alone with no failure, as sc-134137', () => {
    const m = startOf('cancelBesideNone', false);

    expect(m.draft).toMatchObject({ step: 'write', cancelled: true });
    expect(m.draft?.failedBeside).toBeUndefined();
  });
});
