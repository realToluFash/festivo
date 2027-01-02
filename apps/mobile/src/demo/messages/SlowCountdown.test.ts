import { describe, expect, it } from 'vitest';

import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import {
  ANSWER_SECONDS,
  type Action,
  COUNTDOWN_SECONDS,
  type Draft,
  type Messages,
  SENDING_SECONDS,
  draftLine,
  ownThreads,
  reduce,
  reopenedApp,
  sendWaits,
  startOf,
} from './MessagesModel.ts';
import { BODY, SUBJECT } from './MessagesSample.ts';
import { W } from './MessagesWords.ts';
import {
  LEFT_AFTER_SLOW_CHECK,
  SLOW_CLOSED_SECONDS,
  SLOW_COUNTDOWN_STATES,
  SLOW_OPEN_SECONDS,
  type SlowCountdownState,
} from './SlowCountdown.ts';
import { CLOSED_UNREAD, LOOK_SECONDS, UNSURE_SEND_WORDS } from './UnsureSend.ts';
import { foundSaid } from './UnsureSendSaid.ts';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);
const ticks = (m: Messages, count: number) =>
  run(m, ...Array.from({ length: count }, (): Action => ({ type: 'tick' })));
const pressOf = (state: SlowCountdownState): Action =>
  state.startsWith('slowSend') ? { type: 'confirm' } : { type: 'checkStatus' };
const pressed = (state: SlowCountdownState) => reduce(startOf(state, false), pressOf(state));
const waitOf = (state: SlowCountdownState) =>
  state === 'slowSend' || state === 'slowCheck' ? SLOW_OPEN_SECONDS : SLOW_CLOSED_SECONDS;
const answered = (state: SlowCountdownState) => ticks(pressed(state), waitOf(state));

function draftOf(m: Messages): Draft {
  if (m.draft == null) throw new Error('no draft');

  return m.draft;
}

describe('A countdown Soirely is slow to confirm (sc-224837)', () => {
  it('keeps the same message waiting, with no number and nothing to cancel, for the whole wait', () => {
    for (const state of SLOW_COUNTDOWN_STATES) {
      let m = pressed(state);
      for (let second = 1; second < waitOf(state); second += 1) {
        m = ticks(m, 1);
        expect(draftOf(m), `${state} ${String(second)}`).toMatchObject({
          step: 'check',
          subject: SUBJECT,
          body: BODY,
        });
        expect(draftLine(draftOf(m), m.thread), state).not.toContain('Sending in');
        expect(reduce(m, { type: 'cancelCountdown' }), state).toEqual(m);
      }
    }
  });

  it('says it waits for confirmation from the press of Send until the answer, in the row too, and never for a Check status', () => {
    for (const state of SLOW_COUNTDOWN_STATES) {
      const bySend = state.startsWith('slowSend');
      expect(sendWaits(draftOf(startOf(state, false))), state).toBe(false);
      for (const m of [pressed(state), ticks(pressed(state), waitOf(state) - 1)]) {
        expect(sendWaits(draftOf(m)), state).toBe(bySend);
        expect(draftLine(draftOf(m), m.thread), state).toBe(
          bySend ? W.sendWaiting : UNSURE_SEND_WORDS.en.checking,
        );
      }
      expect(sendWaits(draftOf(answered(state))), state).toBe(false);
    }
  });

  it('takes no second Send, Schedule, change or lookup during the wait', () => {
    for (const state of SLOW_COUNTDOWN_STATES) {
      const m = ticks(pressed(state), 1);
      for (const action of [
        { type: 'confirm' },
        { type: 'send' },
        { type: 'checkStatus' },
        { type: 'changeIt' },
        { type: 'when', open: true },
        { type: 'schedule', at: { date: '2026-06-20', time: '09:00' } },
      ] satisfies Action[])
        expect(reduce(m, action).draft, `${state} ${action.type}`).toEqual(m.draft);
    }
  });

  it('gives a Send still open the whole ten seconds, and a Cancel at 1 puts the message back', () => {
    const open = answered('slowSend');
    expect(draftOf(open)).toMatchObject({ step: 'countdown', seconds: COUNTDOWN_SECONDS });

    const held = reduce(ticks(open, COUNTDOWN_SECONDS - 1), { type: 'cancelCountdown' });
    expect(draftOf(held)).toMatchObject({ step: 'countdown', seconds: 1 });
    expect(draftOf(ticks(held, ANSWER_SECONDS))).toMatchObject({
      step: 'write',
      cancelled: true,
      subject: SUBJECT,
      body: BODY,
    });
  });

  it('shows only what is left after a slow Check status, in the row too, and opening it again adds nothing', () => {
    const open = answered('slowCheck');
    expect(draftOf(open)).toMatchObject({ step: 'countdown', seconds: LEFT_AFTER_SLOW_CHECK });
    expect(foundSaid(draftOf(open))).toBe('Sending in 3…');
    expect(draftLine(draftOf(open), open.thread)).toContain('Sending in 3…');

    const later = ticks(open, 1);
    expect(reduce(later, { type: 'checkStatus' })).toEqual(later);
    expect(draftOf(later).seconds).toBe(LEFT_AFTER_SLOW_CHECK - 1);

    const over = ticks(open, LEFT_AFTER_SLOW_CHECK);
    expect(draftOf(over).step).toBe('sending');
    expect(reduce(over, { type: 'cancelCountdown' })).toEqual(over);
    expect(draftOf(ticks(over, SENDING_SECONDS)).step).toBe('sent');
  });

  it('goes straight to Sending… or the sent message once it is too late to cancel', () => {
    for (const state of ['slowSendSending', 'slowCheckSending'] as const) {
      const m = answered(state);
      expect(draftOf(m).step, state).toBe('sending');
      expect(foundSaid(draftOf(m)), state).toMatch(
        /^Message queued\. Sending to \d+ people now\.$/u,
      );
      expect(reduce(m, { type: 'cancelCountdown' }), state).toEqual(m);
      expect(draftOf(ticks(m, SENDING_SECONDS)).step, state).toBe('sent');
    }
    for (const state of ['slowSendSent', 'slowCheckSent'] as const) {
      expect(draftOf(answered(state)).step, state).toBe('sent');
      expect(foundSaid(draftOf(answered(state))), state).toContain('Reached');
    }
  });

  it('offers Check status on the same message when the outcome could not be read, and then finds it', () => {
    for (const state of ['slowSendUnread', 'slowCheckUnread'] as const) {
      const m = answered(state);
      expect(draftOf(m), state).toMatchObject({ step: 'check', body: BODY });
      expect(draftLine(draftOf(m), m.thread), state).toBe(CLOSED_UNREAD);
      expect(ownThreads(m)).toHaveLength(ownThreads(startOf(state, false)).length);
      expect(draftOf(ticks(reduce(m, { type: 'checkStatus' }), LOOK_SECONDS)).step, state).toBe(
        'sent',
      );
    }
  });

  it('still says it is too late to cancel after the app is closed and opened again', () => {
    for (const state of ['slowSendUnread', 'slowCheckUnread'] as const) {
      const row = ownThreads(reopenedApp(answered(state)))[0];
      expect(row?.draft == null ? null : draftLine(row.draft), state).toBe(CLOSED_UNREAD);
    }
  });

  it('is linked from the demo home, each state once', () => {
    const states = MESSAGES_BOARDS.map((board) => board.state);
    for (const state of SLOW_COUNTDOWN_STATES)
      expect(states.filter((one) => one === state)).toEqual([state]);
  });
});
