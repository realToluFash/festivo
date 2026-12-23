import { describe, expect, it } from 'vitest';

import { sendWithout, waitsCheckOf } from './CheckWaits.ts';
import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import {
  ANSWER_SECONDS,
  type Action,
  type Draft,
  type Messages,
  SENDING_SECONDS,
  draftLine,
  ownThreads,
  reduce,
  sectionsOf,
  startOf,
} from './MessagesModel.ts';
import { BODY, SUBJECT } from './MessagesSample.ts';
import { chosenAudience } from './ToAudience.ts';
import {
  FOUND_AT_SECONDS,
  LOOK_SECONDS,
  UNSURE_SEND_STATES,
  UNSURE_SEND_WORDS,
  type UnsureSendState,
  unsureLine,
} from './UnsureSend.ts';
import { foundSaid } from './UnsureSendSaid.ts';

const AT = { date: '2026-06-20', time: '09:00' };

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);
const ticks = (m: Messages, count: number) =>
  run(m, ...Array.from({ length: count }, (): Action => ({ type: 'tick' })));
const opens = (state: UnsureSendState) => startOf(state, false);
const checked = (m: Messages) => ticks(reduce(m, { type: 'checkStatus' }), LOOK_SECONDS);

function draftOf(m: Messages): Draft {
  if (m.draft == null) throw new Error('no draft');

  return m.draft;
}

describe('a New message whose answer to Send is lost (sc-203546)', () => {
  it('keeps the check as pressed and unconfirmed once the wait runs out, with no countdown claimed', () => {
    const m = ticks(opens('sendUnsure'), ANSWER_SECONDS);

    expect(draftOf(m)).toMatchObject({
      step: 'check',
      to: 'coming',
      subject: SUBJECT,
      body: BODY,
      channels: { email: true, sms: true, wa: false },
      unsure: { tries: 0 },
    });
    expect(draftOf(m).going).toBeUndefined();
    expect(ticks(m, 20)).toEqual(m);
  });

  it('lets nothing send, schedule or change the message while it is unconfirmed or being checked', () => {
    const unsure = opens('sendUnsureStill');
    for (const m of [unsure, reduce(unsure, { type: 'checkStatus' })])
      for (const action of [
        { type: 'confirm' },
        ...sendWithout(['sms']),
        { type: 'send' },
        { type: 'when', open: true },
        { type: 'schedule', at: AT },
        { type: 'changeIt' },
        { type: 'channel', key: 'sms' },
        { type: 'chooseTo', to: 'all' },
        { type: 'audience', audience: chosenAudience([]) },
        { type: 'subject', text: 'Other' },
        { type: 'body', text: 'Other words' },
      ] satisfies Action[])
        expect(reduce(m, action).draft, action.type).toEqual(m.draft);
    expect(reduce(unsure, { type: 'when', open: true }).when).toBe(false);
    expect(reduce(unsure, { type: 'picking', open: true }).picking).toBe(false);
  });

  it('starts no second lookup while one is running', () => {
    const once = ticks(reduce(opens('sendUnsureStill'), { type: 'checkStatus' }), 1);

    expect(reduce(once, { type: 'checkStatus' })).toEqual(once);
  });

  it('stays unconfirmed when the lookup finds nothing, and offers Check status again', () => {
    const still = checked(opens('sendUnsureStill'));
    const unsure = draftOf(still).unsure;

    expect(unsure).toMatchObject({ tries: 1 });
    expect(unsure?.lookIn).toBeUndefined();
    expect(unsure == null ? '' : unsureLine(unsure)).toBe(
      'We still cannot confirm whether Soirely accepted your message.',
    );
    expect(draftOf(checked(still)).step).toBe('sent');
  });

  it('finds the countdown at what is left of it, and its Cancel puts the message back', () => {
    const found = checked(ticks(opens('sendUnsure'), ANSWER_SECONDS));

    expect(draftOf(found)).toMatchObject({ step: 'countdown', seconds: FOUND_AT_SECONDS });
    expect(foundSaid(draftOf(found))).toBe('Sending in 6…');
    expect(ownThreads(found)).toHaveLength(ownThreads(opens('sendUnsure')).length);

    const back = ticks(reduce(found, { type: 'cancelCountdown' }), ANSWER_SECONDS);
    expect(draftOf(back)).toMatchObject({
      step: 'write',
      cancelled: true,
      subject: SUBJECT,
      body: BODY,
    });
    expect(draftOf(ticks(found, FOUND_AT_SECONDS + SENDING_SECONDS)).step).toBe('sent');
  });

  it('opens the sent message, or what Soirely recorded when nobody matched', () => {
    expect(draftOf(checked(opens('sendUnsureSent')))).toMatchObject({ step: 'sent' });

    const nobody = draftOf(checked(opens('sendUnsureNobody')));
    expect(nobody).toMatchObject({ outcome: 'nobody' });
    expect(foundSaid(nobody)).toContain('no guest matched');
  });

  it('gives Send back with the message kept only once Soirely says it never accepted it', () => {
    const refused = checked(opens('sendUnsureRefused'));

    expect(draftOf(refused)).toMatchObject({ step: 'check', going: 'refused', body: BODY });
    expect(draftOf(refused).unsure).toBeUndefined();
    expect(draftOf(ticks(reduce(refused, { type: 'confirm' }), ANSWER_SECONDS))).toMatchObject({
      step: 'countdown',
      seconds: 10,
    });
  });

  it('shows the refusal and nothing of the message once the host has lost access, from its row too', () => {
    const away = reduce(reduce(opens('sendUnsureNoAccess'), { type: 'checkStatus' }), {
      type: 'newMessage',
      latestWaiting: true,
    });
    for (const m of [checked(opens('sendUnsureNoAccess')), ticks(away, LOOK_SECONDS)])
      expect(m).toMatchObject({ forbidden: true, open: null, draft: null, thread: null, kept: [] });
  });

  it('keeps the three ticks after Send by email only, and finds it going by Email alone', () => {
    const m = opens('sendUnsureEmailOnly');
    const drops = waitsCheckOf(draftOf(m), m.balance)?.way?.drops ?? [];
    expect(drops).toEqual(['sms', 'wa']);

    const lost = ticks(run(m, ...sendWithout(drops)), ANSWER_SECONDS);
    expect(draftOf(lost)).toMatchObject({
      step: 'check',
      channels: { email: true, sms: true, wa: true },
      unsure: { tries: 0 },
    });
    expect(draftOf(checked(lost))).toMatchObject({
      step: 'countdown',
      channels: { email: true, sms: false, wa: false },
    });
  });

  it('says so in its row, never not sent yet, and leaves New free for another message', () => {
    const m = opens('sendUnsureSent');
    expect(draftLine(draftOf(m), m.thread)).toBe(UNSURE_SEND_WORDS.status);

    const other = reduce(m, { type: 'newMessage', latestWaiting: true });
    expect(draftOf(other).body).toBe('');
    expect(other.kept[0]?.draft.unsure).toBeDefined();
    expect(sectionsOf(other).top).toContainEqual({ kind: 'draft', id: 'new-1' });
  });

  it('links each state from the demo home', () => {
    const states = MESSAGES_BOARDS.map((board) => board.state);

    for (const state of UNSURE_SEND_STATES) expect(states).toContain(state);
  });
});
