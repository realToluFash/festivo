import { describe, expect, it } from 'vitest';

import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import {
  ANSWER_SECONDS,
  type Action,
  COUNTDOWN_SECONDS,
  type Draft,
  GATES,
  type Messages,
  SENDING_SECONDS,
  draftLine,
  draftRowTime,
  draftTitle,
  followChipLeft,
  ownThreads,
  quietOf,
  reduce,
  reopenedApp,
  sectionsOf,
  startOf,
} from './MessagesModel.ts';
import { FOLLOW_UP, SUBJECT } from './MessagesSample.ts';
import { sayNobody } from './ScheduledSave.ts';
import { UNSURE_FOLLOW_STATES, type UnsureFollowState } from './UnsureFollow.ts';
import { FOUND_AT_SECONDS, LOOK_SECONDS, UNSURE_SEND_WORDS } from './UnsureSend.ts';
import { foundSaid } from './UnsureSendSaid.ts';

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);
const ticks = (m: Messages, count: number) =>
  run(m, ...Array.from({ length: count }, (): Action => ({ type: 'tick' })));
const opens = (state: UnsureFollowState) => startOf(state, false);
const checked = (m: Messages) => ticks(reduce(m, { type: 'checkStatus' }), LOOK_SECONDS);

function draftOf(m: Messages): Draft {
  if (m.draft == null) throw new Error('no draft');

  return m.draft;
}

const KEPT = {
  step: 'check',
  subject: '',
  body: FOLLOW_UP,
  to: 'coming',
  channels: { email: true, sms: true, wa: false },
};

/** The first message, sent, with its receipt's count, still above whatever became of the follow-up. */
function firstKept(m: Messages) {
  expect(m.thread?.earlier[0]).toMatchObject({ step: 'sent', subject: SUBJECT, seen: 41 });
  expect(m.thread?.earlier).toHaveLength(1);
}

describe('a follow-up whose answer to Send is lost (sc-221370)', () => {
  it('stays in its conversation as pressed, unconfirmed, and nothing sends or changes it', () => {
    const m = ticks(opens('followUnsure'), ANSWER_SECONDS);

    expect(draftOf(m)).toMatchObject({ ...KEPT, unsure: { tries: 0 } });
    firstKept(m);
    for (const action of [
      { type: 'confirm' },
      { type: 'send' },
      { type: 'when', open: true },
      { type: 'changeIt' },
      { type: 'channel', key: 'sms' },
      { type: 'body', text: 'Other words' },
      { type: 'followUp', base: null },
    ] satisfies Action[])
      expect(reduce(m, action).draft, action.type).toEqual(m.draft);
  });

  it('finds the countdown, and its Cancel puts the words back under the first message', () => {
    const found = checked(ticks(opens('followUnsure'), ANSWER_SECONDS));
    expect(draftOf(found)).toMatchObject({ step: 'countdown', seconds: FOUND_AT_SECONDS });
    firstKept(found);

    const back = ticks(reduce(found, { type: 'cancelCountdown' }), ANSWER_SECONDS);
    expect(draftOf(back)).toMatchObject({ step: 'write', cancelled: true, body: FOLLOW_UP });
    firstKept(back);
  });

  it('stays unconfirmed when the lookup finds nothing, and a later one finds the same follow-up', () => {
    const still = checked(opens('followUnsureStill'));
    expect(draftOf(still)).toMatchObject({ ...KEPT, unsure: { tries: 1 } });

    const sent = checked(still);
    expect(draftOf(sent)).toMatchObject({ step: 'sent', body: FOLLOW_UP });
    firstKept(sent);
  });

  it('starts one lookup however often it is pressed', () => {
    const once = ticks(reduce(opens('followUnsureStill'), { type: 'checkStatus' }), 1);

    expect(reduce(once, { type: 'checkStatus' })).toEqual(once);
  });

  it('opens it still sending, with no countdown to cancel', () => {
    const m = checked(opens('followUnsureSending'));

    expect(draftOf(m)).toMatchObject({ step: 'sending', wait: SENDING_SECONDS });
    expect(draftOf(ticks(m, SENDING_SECONDS)).step).toBe('sent');
  });

  it('keeps the first message above a follow-up that matched nobody, whose chip names no count', () => {
    const m = checked(opens('followUnsureNobody'));

    firstKept(m);
    expect(foundSaid(draftOf(m))).toContain('At 10:05 no guest matched');
    expect(draftTitle(draftOf(m), m.thread)).toBe(SUBJECT);
    expect(followChipLeft(draftOf(m))).not.toMatch(/\d/u);
    expect(draftLine(draftOf(m), m.thread)).toBe(`Follow-up · ${sayNobody.row('10:05')}`);
    expect(draftLine(draftOf(m))).toBe(sayNobody.row('10:05'));
  });

  it('gives Send back only once refused, or at once when offline, and a retry makes one follow-up', () => {
    const refused = checked(opens('followUnsureRefused'));
    expect(draftOf(refused)).toMatchObject({ ...KEPT, going: 'refused' });

    const offline = opens('followUnsureOffline');
    expect(draftOf(offline)).toMatchObject({ ...KEPT, going: 'offline' });
    expect(ticks(offline, 20)).toEqual(offline);

    for (const m of [refused, offline]) {
      const again = ticks(reduce(m, { type: 'confirm' }), ANSWER_SECONDS);
      expect(draftOf(again)).toMatchObject({ step: 'countdown', seconds: COUNTDOWN_SECONDS });
      firstKept(again);
    }
  });

  it('hides the 09:00 line while it is unconfirmed, and brings it back with a refusal', () => {
    const m = opens('followUnsureQuiet');
    expect(quietOf(draftOf(m), m.clock)).toContain('09:00');

    const lost = ticks(reduce(m, { type: 'confirm' }), ANSWER_SECONDS);
    expect(quietOf(draftOf(lost), lost.clock)).toBeNull();

    const refused = checked(lost);
    expect(draftOf(refused)).toMatchObject({ ...KEPT, going: 'refused' });
    expect(quietOf(draftOf(refused), refused.clock)).toContain('09:00');
  });

  it('shows the refusal and nothing of either message once access is gone', () => {
    expect(checked(opens('followUnsureNoAccess'))).toMatchObject({
      forbidden: true,
      open: null,
      draft: null,
      thread: null,
      kept: [],
    });
  });

  it('says so in the first message’s one row, as a follow-up, with no time', () => {
    for (const [state, words] of [
      ['followUnsureReopened', UNSURE_SEND_WORDS.en.status],
      ['followUnsureReopenedWaiting', UNSURE_SEND_WORDS.en.status],
      ['followUnsureReopenedStill', UNSURE_SEND_WORDS.en.still],
    ] as const) {
      const list = opens(state);
      expect(list, state).toMatchObject({ open: null, thread: null, draft: null });
      const [row, ...others] = ownThreads(list).filter((own) => own.id === 'new-1');
      if (row == null) throw new Error('no row');
      expect(others).toEqual([]);
      expect(draftTitle(row.draft, row.thread)).toBe(SUBJECT);
      expect(draftLine(row.draft, row.thread)).toBe(`Follow-up · ${words}`);
      expect(draftRowTime(row.draft, 'en-US', row.thread)).toBe('');
      expect(sectionsOf(list).top).toEqual([{ kind: 'draft', id: 'new-1' }]);
      expect(ticks(list, 20)).toEqual(list);

      const opened = reduce(list, { type: 'openThread', id: 'new-1' });
      expect(draftOf(opened)).toMatchObject(KEPT);
      expect(reduce(opened, { type: 'confirm' }).draft).toEqual(opened.draft);
    }
  });

  it('no longer reads as unconfirmed after a closing once the outcome is known', () => {
    const known = reopenedApp(
      checked(reduce(opens('followUnsureReopenedStill'), { type: 'openThread', id: 'new-1' })),
    );
    const row = ownThreads(known).find((own) => own.id === 'new-1');

    expect(row?.draft).toMatchObject({ step: 'sent' });
    expect(row?.draft.unsure).toBeUndefined();
  });

  it('leaves New free while it is unconfirmed', () => {
    const other = reduce(opens('followUnsureStill'), { type: 'newMessage', latestWaiting: true });

    expect(draftOf(other).body).toBe('');
    expect(other.kept[0]).toMatchObject({ id: 'new-1', draft: { unsure: { tries: 0 } } });
  });

  it('says its row in each language', () => {
    for (const [state, language, start] of [
      ['followUnsureEs', 'es', 'Seguimiento'],
      ['followUnsureFr', 'fr', 'Suivi'],
      ['followUnsurePt', 'pt', 'Seguimento'],
    ] as const) {
      const m = opens(state);
      expect(draftLine(draftOf(m), m.thread)).toBe(
        `${start} · ${UNSURE_SEND_WORDS[language].status}`,
      );
    }
  });

  it('links each state from the demo home', () => {
    const states = MESSAGES_BOARDS.map((board) => board.state);

    for (const state of UNSURE_FOLLOW_STATES) expect(states).toContain(state);
  });
});

describe('an earlier follow-up cancelled while this one is unconfirmed (sc-221370)', () => {
  const beside = () => ticks(opens('followUnsureBeside'), ANSWER_SECONDS + 1);
  const INDEX = 1;
  const besideOf = (m: Messages) => m.thread?.earlier[INDEX];
  const lookedAt = (m: Messages) =>
    ticks(reduce(m, { type: 'checkEarlier', index: INDEX }), LOOK_SECONDS);
  const finding = (finds: 'refused' | 'countdown' | 'nobody'): Messages => {
    const m = beside();
    const earlier = m.thread?.earlier.map((one, at) =>
      at === INDEX && one.unsure != null && one.unsure.at == null
        ? { ...one, unsure: { ...one.unsure, finds } }
        : one,
    );

    return m.thread == null ? m : { ...m, thread: { ...m.thread, earlier: earlier ?? [] } };
  };

  it('waits for the Send to be given up on, then gives the box its words and keeps the other as its own bubble', () => {
    expect(draftOf(ticks(opens('followUnsureBeside'), ANSWER_SECONDS)).body).toBe(FOLLOW_UP);

    const m = beside();
    expect(draftOf(m)).toMatchObject({ step: 'write', cancelled: true, body: GATES });
    expect(draftOf(m).unsure).toBeUndefined();
    expect(besideOf(m)).toMatchObject({ body: FOLLOW_UP, unsure: { tries: 0 } });
    expect(besideOf(m)?.notSent).toBeUndefined();
    expect(draftLine(draftOf(m), m.thread)).toBe(`Follow-up · ${UNSURE_SEND_WORDS.en.status}`);
  });

  it('checks the one beside the box without touching the box', () => {
    const m = lookedAt(beside());

    expect(besideOf(m)).toMatchObject({ step: 'sent', body: FOLLOW_UP });
    expect(draftOf(m)).toEqual(draftOf(beside()));
  });

  it('offers Try again only once Soirely says it was never accepted', () => {
    const m = lookedAt(finding('refused'));

    expect(besideOf(m)).toMatchObject({ step: 'failed', notSent: { why: 'refused' } });
    expect(besideOf(m)?.unsure).toBeUndefined();
    expect(besideOf(m)?.going).toBeUndefined();
  });

  it('puts both messages’ words in the box when the one found counting down is cancelled', () => {
    const found = lookedAt(finding('countdown'));
    expect(besideOf(found)).toMatchObject({ step: 'countdown', seconds: FOUND_AT_SECONDS });

    const back = ticks(reduce(found, { type: 'cancelEarlier', index: INDEX }), ANSWER_SECONDS);
    expect(draftOf(back).body).toBe(`${FOLLOW_UP}\n\n${GATES}`);
    expect(back.thread?.earlier).toHaveLength(1);
  });

  it('says what Soirely recorded when it matched nobody', () => {
    expect(besideOf(lookedAt(finding('nobody')))).toMatchObject({ outcome: 'nobody' });
  });

  it('keeps it unconfirmed through a closing, its lookup not resumed', () => {
    const cut = reopenedApp(ticks(reduce(beside(), { type: 'checkEarlier', index: INDEX }), 1));
    const row = ownThreads(cut).find((own) => own.id === 'new-1');

    expect(row?.thread.earlier[INDEX]?.unsure).toMatchObject({ tries: 0 });
    expect(row?.thread.earlier[INDEX]?.unsure?.lookIn).toBeUndefined();
    expect(ticks(cut, 20)).toEqual(cut);
  });
});
