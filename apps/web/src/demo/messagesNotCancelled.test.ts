import { describe, expect, it } from 'vitest';

import {
  type Inbox,
  FOLLOW_UP,
  SCHEDULED,
  cancelledFocus,
  changed,
  draftOf,
  sectionsOf,
  seedOf,
} from './messages.ts';
import { GROUPS } from './messagesTo.ts';
import { NCW, NOT_CANCELLED_STATES, atZero } from './messagesNotCancelled.ts';

function tickTo(inbox: Inbox, ticks: number): Inbox {
  let now = inbox;

  for (let at = 0; at < ticks; at += 1) now = changed(now, { kind: 'tick' });

  return now;
}

const rowWords = (inbox: Inbox) =>
  Object.values(sectionsOf(inbox, GROUPS))
    .flat()
    .map((row) => `${row.title} ${row.line}`)
    .join(' ');

describe('A Cancel that did not stop the message (sc-134174)', () => {
  it('opens a refused Cancel with the countdown still running at 7 and its line under it', () => {
    const offline = seedOf('notCancelledOffline');
    const last = offline.outs.at(-1);

    expect(offline.outs).toHaveLength(2);
    expect(last).toMatchObject({ stage: 'countdown', left: 7, notCancelled: 'offline' });
    expect(last?.body).toEqual([{ kind: 'text', text: FOLLOW_UP }]);
    expect(seedOf('notCancelledRetry').outs.at(-1)?.notCancelled).toBe('retry');
    expect(NCW.offline).toBe('Not cancelled. Check your connection and try again.');
    expect(NCW.retry).toBe('Not cancelled. Try again in a moment.');
  });

  it('stops the message on a second Cancel: the line goes, the words go back, the cancelled line shows', () => {
    const after = changed(seedOf('notCancelledOffline'), { kind: 'cancel' });

    expect(after.outs).toHaveLength(1);
    expect(after.outs.some((out) => out.notCancelled != null)).toBe(false);
    expect(after.cancelled).toBe(true);
    expect(after.draft?.body).toEqual([{ kind: 'text', text: FOLLOW_UP }]);
  });

  it('takes the line away at the second Cancel’s press, while the countdown holds for the answer', () => {
    const held = changed(seedOf('notCancelledOffline'), { kind: 'hold' });
    const last = held.outs.at(-1);

    expect(last).toMatchObject({ stage: 'countdown', left: 7, holding: true });
    expect(last?.notCancelled).toBeUndefined();
    expect(changed(held, { kind: 'cancel' }).cancelled).toBe(true);
  });

  it('puts a Scheduled row’s message back to Scheduled on a second Cancel', () => {
    const after = changed(seedOf('notCancelledSendNow'), { kind: 'cancel' });

    expect(after.outs).toEqual([]);
    expect(after.scheds).toEqual([SCHEDULED]);
    expect(after.pane).toEqual({ kind: 'convo', id: SCHEDULED.id });
    expect(after.outs.some((out) => out.notCancelled != null)).toBe(false);
    expect(after.draft).toBeNull();
  });

  it('puts focus on the row’s Send now when a Scheduled message’s second Cancel works, and in the field otherwise', () => {
    expect(cancelledFocus(seedOf('notCancelledSendNow'))).toBe('send-now');
    expect(cancelledFocus(seedOf('notCancelledOffline'))).toBe('body');
    expect(cancelledFocus(seedOf('notCancelledNew'))).toBe('body');
  });

  it('reads It went at 0 and keeps it once sent', () => {
    const atZeroNow = tickTo(seedOf('notCancelledRetry'), 7);
    const last = atZeroNow.outs.at(-1);

    expect(last).toMatchObject({ stage: 'sending', left: 0, notCancelled: 'went' });
    expect(
      changed(atZeroNow, { kind: 'stage', from: 'sending', to: 'sent' }).outs.at(-1),
    ).toMatchObject({ stage: 'sent', notCancelled: 'went' });
    expect(atZero(undefined)).toBeUndefined();
    expect(tickTo(seedOf('countdown'), 10).outs.at(-1)?.notCancelled).toBeUndefined();
  });

  it('opens too late as sent with It went, nothing back in the box and no cancelled line', () => {
    for (const state of [
      'notCancelledWent',
      'notCancelledNewWent',
      'notCancelledSendNowWent',
    ] as const) {
      const went = seedOf(state);

      expect(went.outs.at(-1)).toMatchObject({ stage: 'sent', notCancelled: 'went' });
      expect(went.cancelled).toBe(false);
      expect(went.draft).toBeNull();
    }
    expect(NCW.went).toBe('Not cancelled. It went before your Cancel reached Soirely.');
  });

  it('takes the line away when the next message is sent', () => {
    const went = seedOf('notCancelledWent');
    const writing = changed(went, {
      kind: 'compose',
      draft: { ...draftOf(went.outs[0]!.to, 'check', true, 'new'), subject: '' },
    });
    const next = changed(writing, { kind: 'go' });

    expect(next.outs).toHaveLength(3);
    expect(next.outs.map((out) => out.notCancelled)).toEqual([undefined, undefined, undefined]);
  });

  it('takes the line away at the next Send’s press, before Soirely answers', () => {
    const went = seedOf('notCancelledWent');
    const writing = changed(went, {
      kind: 'compose',
      draft: { ...draftOf(went.outs[0]!.to, 'check', true, 'new'), subject: '' },
    });
    const pressed = changed(writing, { kind: 'press' });

    expect(pressed.draft?.going).toBe('waiting');
    expect(pressed.outs.some((out) => out.notCancelled != null)).toBe(false);
  });

  it('takes the line away when a Tell guests message is sent', () => {
    const went = seedOf('notCancelledWent');
    const out = { ...went.outs.at(-1)!, notCancelled: undefined };
    const next = changed(went, { kind: 'tellSent', untold: [], out });

    expect(next.outs).toHaveLength(went.outs.length + 1);
    expect(next.outs.some((one) => one.notCancelled != null)).toBe(false);
  });

  it('never puts the line on the list’s row', () => {
    for (const { key } of NOT_CANCELLED_STATES)
      expect(rowWords(seedOf(key))).not.toContain('Not cancelled');
  });
});
