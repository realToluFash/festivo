import { describe, expect, it } from 'vitest';

import {
  ANSWER_SECONDS,
  LEFT_AT_OPEN,
  type Messages,
  MESSAGES_STATES,
  draftLine,
  reduce,
  startOf,
} from './MessagesModel.ts';
import { FOLLOW_UP } from './MessagesSample.ts';
import { W } from './MessagesWords.ts';

function tickTo(m: Messages, ticks: number): Messages {
  let now = m;

  for (let at = 0; at < ticks; at += 1) now = reduce(now, { type: 'tick' });

  return now;
}

describe('A follow-up whose Cancel did not stop it (sc-134174)', () => {
  it('has its three states before sc-152467’s three and sc-163882’s seventeen', () => {
    const at = MESSAGES_STATES.indexOf('invitedNote');

    expect(MESSAGES_STATES.slice(at - 3, at)).toEqual([
      'notCancelledOffline',
      'notCancelledRetry',
      'notCancelledWent',
    ]);
  });

  it('opens counting at 7 with the line, Cancel still there', () => {
    const offline = startOf('notCancelledOffline', false);

    expect(offline.draft).toMatchObject({
      step: 'countdown',
      seconds: LEFT_AT_OPEN,
      body: FOLLOW_UP,
      notCancelled: 'offline',
    });
    expect(offline.thread?.earlier).toHaveLength(1);
    expect(startOf('notCancelledRetry', false).draft?.notCancelled).toBe('retry');
  });

  it('stops it on a second Cancel: the line goes and the words are back in the box', () => {
    const held = reduce(startOf('notCancelledRetry', true), { type: 'cancelCountdown' });

    expect(held.draft).toMatchObject({ step: 'countdown', seconds: LEFT_AT_OPEN });
    expect(held.draft?.notCancelled).toBeUndefined();

    const after = tickTo(held, ANSWER_SECONDS);

    expect(after.draft).toMatchObject({ step: 'write', cancelled: true, body: FOLLOW_UP });
    expect(after.draft?.notCancelled).toBeUndefined();
  });

  it('reads It went at 0, and keeps it once the message is sent', () => {
    const atZero = tickTo(startOf('notCancelledOffline', false), LEFT_AT_OPEN);

    expect(atZero.draft).toMatchObject({ step: 'sending', notCancelled: 'went' });
    expect(tickTo(atZero, 3).draft).toMatchObject({ step: 'sent', notCancelled: 'went' });
    expect(tickTo(startOf('countdown', false), 10).draft?.notCancelled).toBeUndefined();
  });

  it('opens too late as sent with It went, nothing back in the box', () => {
    const went = startOf('notCancelledWent', false);

    expect(went.draft).toMatchObject({ step: 'sent', cancelled: false, notCancelled: 'went' });
    expect(W.notCancelledWent).toBe('Not cancelled. It went before your Cancel reached Soirely.');
  });

  it('keeps It went on the sent message through Follow up, and takes it away on the next send', () => {
    const followed = reduce(startOf('notCancelledWent', false), { type: 'followUp', base: null });

    expect(followed.thread?.earlier.at(-1)?.notCancelled).toBe('went');
    expect(followed.draft?.step).toBe('write');

    let checking = reduce(followed, { type: 'body', text: 'See you there' });
    checking = reduce(checking, { type: 'send' });
    expect(checking.draft?.step).toBe('check');
    expect(checking.thread?.earlier.at(-1)?.notCancelled).toBe('went');

    const pressed = reduce(checking, { type: 'confirm' });

    expect(pressed.thread?.earlier.some((one) => one.notCancelled != null)).toBe(false);
    expect(tickTo(pressed, ANSWER_SECONDS).draft?.step).toBe('countdown');
  });

  it('never puts the line on the list’s row', () => {
    for (const state of ['notCancelledOffline', 'notCancelledRetry', 'notCancelledWent'] as const) {
      const m = startOf(state, true);
      const line = m.draft == null ? '' : draftLine(m.draft, m.thread);

      expect(line).not.toContain('Not cancelled');
    }
  });
});
