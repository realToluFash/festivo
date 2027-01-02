import { describe, expect, it } from 'vitest';

import { attemptLine } from './scheduleAttempt.ts';
import { LEFT_AFTER_CHECK, SENDING_SECONDS, sendLine } from './sendAttempt.ts';
import { type Act, type Flow, listedDrafts, openRow, reduce, sendOwed } from './writeFlow.ts';
import { type StateKey, GOES_AT, STARTS } from './writeStates.ts';
import { LANGUAGES, speechIn } from './writeWords.ts';

const SENT_AT = '2026-10-24T08:41:00Z';
const SEND: Act = { do: 'confirm', at: SENT_AT, without: null };
const LATE: Act = { do: 'answered' };
const TICK: Act = { do: 'tick' };
const CLOSED = 'Your message can no longer be cancelled. We could not load its status.';

const run = (flow: Flow, ...acts: readonly Act[]) => acts.reduce(reduce, flow);
const ticks = (count: number) => Array.from({ length: count }, () => TICK);
const at = (state: StateKey) => STARTS[state]().flow;
const pressed = (after: 'send' | 'check', finds: '' | '-sending' | '-sent' | '-unread') =>
  run(at(`slow-${after}${finds}`), after === 'send' ? SEND : { do: 'checkStatus' });
const { t } = speechIn('en');
const line = ({ attempt }: Pick<Flow, 'attempt'>) => attempt && attemptLine(t, attempt);
const BOTH = ['send', 'check'] as const;

describe.each(BOTH)('a slow answer after %s (sc-224837)', (after) => {
  it('has no message to cancel, and takes no second Send, while it waits', () => {
    const flow = pressed(after, '');
    const tried: readonly Act[] = [
      SEND,
      { do: 'checkStatus' },
      { do: 'send' },
      { do: 'write', part: { title: 'Other' } },
      { do: 'schedule', goesAt: GOES_AT },
      { do: 'sheet', sheet: 'when' },
      { do: 'unanswered' },
      { do: 'checked' },
      TICK,
    ];

    expect([flow.messages, flow.sheet]).toEqual([[], 'check']);
    for (const one of tried) expect(run(flow, one)).toEqual(flow);
  });

  it('says what it waits for in the check and in its one row, also once it is left', () => {
    const flow = pressed(after, '');
    const words = after === 'send' ? 'Waiting for confirmation…' : 'Checking message status…';
    const left = run(flow, { do: 'edit' });

    expect([line(flow), left.page.kind]).toEqual([words, 'list']);
    for (const one of [flow, left])
      expect(listedDrafts(one).map(({ attempt }) => attempt && attemptLine(t, attempt))).toEqual([
        words,
      ]);
    expect(listedDrafts(left)[0]?.id).toBe(openRow(flow));
  });

  it('opens a window still open, and Cancel gives the message back', () => {
    const before = at(`slow-${after}`).written;
    const open = run(pressed(after, ''), LATE);
    const [message] = open.messages;

    expect(message).toMatchObject({
      state: 'counting',
      left: after === 'send' ? 10 : LEFT_AFTER_CHECK,
      sentAt: after === 'send' ? SENT_AT : expect.any(String),
    });
    const last = run(open, ...ticks((message?.left ?? 0) - 1));
    expect(last.messages[0]).toMatchObject({ state: 'counting', left: 1 });
    expect(run(last, TICK).messages).toMatchObject([{ state: 'sent' }]);
    const cancelled = run(last, { do: 'cancel', id: message?.id ?? '' });

    expect(cancelled).toMatchObject({ messages: [], written: before, attempt: null });
    expect(cancelled.page.kind).toBe('compose');
  });

  it('never moves the deadline, however often it is answered or opened', () => {
    const open = run(pressed(after, ''), LATE, TICK);
    const id = open.messages[0]?.id ?? '';
    const again = run(open, LATE, { do: 'list' }, { do: 'openMessage', id }, LATE);

    expect(again.messages).toEqual(open.messages);
  });

  it('goes straight to a message on its way, which then reaches everybody it can', () => {
    const going = run(pressed(after, '-sending'), LATE);
    expect(going.messages).toMatchObject([{ state: 'sent', onItsWay: true, reached: 12 }]);
    const went = run(going, ...ticks(SENDING_SECONDS));

    expect(went.messages).toMatchObject([{ state: 'sent', onItsWay: false, sending: undefined }]);
    expect(went.messages[0]?.reached).toBeGreaterThan(12);
  });

  it('goes straight to a message that went', () => {
    const sent = run(pressed(after, '-sent'), LATE);

    expect(sent.messages).toMatchObject([{ state: 'sent', onItsWay: false }]);
    expect(sent.page).toEqual({ kind: 'message', id: sent.messages[0]?.id });
    expect(sent.drafts).toEqual([]);
  });

  it('says it is too late to cancel where the outcome was not read, then finds the original', () => {
    const unread = run(pressed(after, '-unread'), LATE);
    expect([line(unread), unread.messages, sendOwed(unread)]).toEqual([CLOSED, [], null]);
    const listed = run(unread, { do: 'list' });
    expect(listed.drafts.map(line as never)).toEqual([CLOSED]);
    const found = run(
      listed,
      { do: 'openDraft', id: listed.drafts[0]?.id ?? '' },
      { do: 'checkStatus' },
      LATE,
    );

    expect([found.messages, found.drafts]).toEqual([
      [expect.objectContaining({ state: 'sent' })],
      [],
    ]);
  });

  it.each(['', '-sending', '-sent', '-unread'] as const)(
    'settles its own row once it is left, and nothing opens: %s',
    (finds) => {
      const other: readonly Act[] = [
        { do: 'edit' },
        { do: 'new' },
        { do: 'write', part: { wire: 'Another' } },
      ];
      const writing = run(pressed(after, finds), ...other);
      const settled = run(writing, LATE);

      expect([settled.page, settled.written, settled.attempt, sendOwed(settled)]).toEqual([
        writing.page,
        writing.written,
        null,
        null,
      ]);
      expect([settled.messages.length, settled.drafts.length]).toEqual(
        finds === '-unread' ? [0, 1] : [1, 0],
      );
      const kept = run(settled, { do: 'list' }).drafts.map(({ id }) => id);
      expect(new Set(kept).size).toBe(kept.length);
    },
  );
});

it('leaves out of a waiting Send the channel that was left out (sc-224837)', () => {
  const flow = at('slow-send-sent');
  const both = { ...flow, written: { ...flow.written, channels: ['email', 'sms'] as const } };
  const sent = run(both, { do: 'confirm', at: SENT_AT, without: ['sms'] }, LATE);

  expect(sent.messages[0]?.written.channels).toEqual(['email']);
});

it('is back after the app is closed, with its own words and the same message to check (sc-224837)', () => {
  const flow = at('slow-unread-reopened');

  expect([flow.page.kind, flow.drafts.map(line as never)]).toEqual(['list', [CLOSED]]);
});

it.each(LANGUAGES)('has a line for each wait, and never a bare key: %s (sc-224837)', (language) => {
  const say = speechIn(language).t;
  const { attempt } = at('slow-check');
  if (attempt?.goesAt !== null) throw new Error('not a Send');
  const lines = [
    attempt,
    { ...attempt, tries: 1 },
    { ...attempt, state: 'waiting' as const },
    { ...attempt, state: 'looking' as const },
    { ...attempt, closed: true as const },
  ].map((one) => sendLine(say, one));

  expect(new Set(lines).size).toBe(5);
  for (const one of lines) expect(one).not.toMatch(/eventMessages|writing\./u);
});
