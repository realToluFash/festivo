import { describe, expect, it } from 'vitest';

import {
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
  it('has its three states last', () => {
    expect(MESSAGES_STATES.slice(-3)).toEqual([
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
    const after = reduce(startOf('notCancelledRetry', true), { type: 'cancelCountdown' });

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

  it('never puts the line on the list’s row', () => {
    for (const state of ['notCancelledOffline', 'notCancelledRetry', 'notCancelledWent'] as const) {
      const m = startOf(state, true);
      const line = m.draft == null ? '' : draftLine(m.draft, m.thread);

      expect(line).not.toContain('Not cancelled');
    }
  });
});
