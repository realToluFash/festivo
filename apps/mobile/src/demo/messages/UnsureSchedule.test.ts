import { describe, expect, it } from 'vitest';

import { sendWithout } from './CheckWaits.ts';
import { checkFootOf } from './checkFoot.ts';
import { MESSAGES_BOARDS } from './MessagesBoards.ts';
import {
  ANSWER_SECONDS,
  type Action,
  type Draft,
  type Messages,
  draftLine,
  draftTitle,
  laterRefused,
  ownThreads,
  pendingScheduleOf,
  reduce,
  reopenedApp,
  startOf,
} from './MessagesModel.ts';
import { BODY, SCHEDULE_AT, SUBJECT } from './MessagesSample.ts';
import {
  UNSURE_SCHEDULE_STATES,
  UNSURE_SCHEDULE_WORDS,
  type UnsureScheduleState,
  chosenShown,
  scheduleWaits,
} from './UnsureSchedule.ts';
import { LOOK_SECONDS, UNSURE_SEND_WORDS } from './UnsureSend.ts';
import { foundSaid } from './UnsureSendSaid.ts';

const OTHER_TIME = { date: '2026-11-06', time: '10:00' };

const run = (m: Messages, ...actions: Action[]) => actions.reduce(reduce, m);
const ticks = (m: Messages, count: number) =>
  run(m, ...Array.from({ length: count }, (): Action => ({ type: 'tick' })));
const opens = (state: UnsureScheduleState) => startOf(state, false);
const checked = (m: Messages) => ticks(reduce(m, { type: 'checkStatus' }), LOOK_SECONDS);
const scheduled = (m: Messages) => reduce(m, { type: 'schedule', at: SCHEDULE_AT });

function draftOf(m: Messages): Draft {
  if (m.draft == null) throw new Error('no draft');

  return m.draft;
}

const KEPT = {
  step: 'check',
  to: 'coming',
  subject: SUBJECT,
  body: BODY,
  channels: { email: true, sms: true, wa: false },
};

describe('a New message whose answer to Schedule is lost (sc-219202)', () => {
  it('waits on When it goes, then closes it on the check, unconfirmed, with the time kept', () => {
    const waiting = scheduled(opens('scheduleUnsure'));
    expect(waiting.when).toBe(true);
    expect(scheduleWaits(draftOf(waiting))).toBe(true);
    expect(scheduled(waiting)).toEqual(waiting);

    const lost = ticks(waiting, ANSWER_SECONDS);
    expect(lost.when).toBe(false);
    expect(draftOf(lost)).toMatchObject({ ...KEPT, unsure: { at: SCHEDULE_AT, tries: 0 } });
    expect(draftOf(lost).at ?? null).toBeNull();
    expect(ticks(lost, 20)).toEqual(lost);
  });

  it('does not stop the request when the sheet is closed, and shows the time over the greyed check', () => {
    const closed = reduce(scheduled(opens('scheduleUnsure')), { type: 'when', open: false });
    expect(closed.when).toBe(false);
    expect(chosenShown(draftOf(closed))?.at).toEqual(SCHEDULE_AT);
    expect(reduce(closed, { type: 'when', open: true })).toEqual(closed);
    expect(draftOf(ticks(closed, ANSWER_SECONDS)).unsure).toMatchObject({ at: SCHEDULE_AT });
  });

  it('lets nothing send, schedule or change the message while it is unconfirmed or being checked', () => {
    const unsure = opens('scheduleUnsureStill');
    for (const m of [unsure, reduce(unsure, { type: 'checkStatus' })])
      for (const action of [
        { type: 'confirm' },
        ...sendWithout(['sms']),
        { type: 'send' },
        { type: 'when', open: true },
        { type: 'schedule', at: SCHEDULE_AT },
        { type: 'schedule', at: OTHER_TIME },
        { type: 'changeIt' },
        { type: 'channel', key: 'sms' },
        { type: 'chooseTo', to: 'all' },
        { type: 'subject', text: 'Other' },
        { type: 'body', text: 'Other words' },
      ] satisfies Action[])
        expect(reduce(m, action), action.type).toMatchObject({ draft: m.draft, when: false });
  });

  it('stays unconfirmed when nothing is found, and a later check opens the one original record', () => {
    const start = opens('scheduleUnsureStill');
    const still = checked(start);
    expect(draftOf(still).unsure).toMatchObject({ tries: 1, at: SCHEDULE_AT });
    expect(draftLine(draftOf(still))).toBe(UNSURE_SCHEDULE_WORDS.en.still);

    const found = checked(still);
    expect(draftOf(found)).toMatchObject({ step: 'scheduled', at: SCHEDULE_AT, body: BODY });
    expect(draftOf(found).unsure).toBeUndefined();
    expect(ownThreads(found)).toHaveLength(ownThreads(start).length);
    expect(ticks(found, 20)).toEqual(found);
  });

  it('opens the record as it stands now', () => {
    for (const [state, record, said] of [
      ['scheduleUnsureSent', { step: 'sent', outcome: 'sent' }, 'reached'],
      ['scheduleUnsureCancelled', { step: 'cancelled' }, 'Cancelled by Bisi Okafor'],
      ['scheduleUnsureNobody', { outcome: 'nobody' }, 'no guest matched'],
      ['scheduleUnsureTooLate', { outcome: 'tooLate' }, 'within 48 hours'],
      ['scheduleUnsureFinished', { step: 'cancelled', finished: true }, 'The event finished'],
    ] as const) {
      const draft = draftOf(checked(opens(state)));
      expect(draft, state).toMatchObject({ ...record, subject: SUBJECT });
      expect(foundSaid(draft)?.toLowerCase(), state).toContain(said.toLowerCase());
    }
    expect(foundSaid(draftOf(checked(scheduleLostNow())))).toBe(
      'Scheduled for Thu, Nov 5 at 09:00.',
    );
  });

  it('gives the check back after a refusal, with the time kept for Later… and gone from a Send', () => {
    const refused = checked(opens('scheduleUnsureRefused'));
    expect(draftOf(refused)).toMatchObject({ ...KEPT, going: 'refused', chosen: SCHEDULE_AT });
    expect(chosenShown(draftOf(refused))).toBeNull();
    expect(reduce(refused, { type: 'when', open: true }).when).toBe(true);
    expect(draftOf(scheduled(refused))).toMatchObject({ step: 'scheduled', at: SCHEDULE_AT });

    const sent = reduce(refused, { type: 'confirm' });
    expect(chosenShown(draftOf(sent))).toBeNull();
    expect(draftOf(ticks(sent, ANSWER_SECONDS)).step).toBe('countdown');
  });

  it('keeps a time that is no longer valid, which When it goes then refuses', () => {
    const { chosen } = draftOf(checked(opens('scheduleUnsureRefusedPast')));
    expect(chosen).toBeDefined();
    expect(chosen != null && laterRefused(chosen)).toBe(true);
    expect(laterRefused(SCHEDULE_AT)).toBe(false);
  });

  it('knows at once that an offline Schedule never left: the check and time stay, with nothing to check', () => {
    const offline = scheduled(opens('scheduleOffline'));
    expect(offline.when).toBe(false);
    expect(draftOf(offline)).toMatchObject({ ...KEPT, going: 'offline', chosen: SCHEDULE_AT });
    expect(draftOf(offline).unsure).toBeUndefined();
    expect(ticks(offline, 20)).toEqual(offline);
    expect(draftOf(scheduled(offline))).toMatchObject({ step: 'scheduled', at: SCHEDULE_AT });
  });

  it('shows the refusal and nothing of the message once the host has lost access', () => {
    expect(checked(opens('scheduleUnsureNoAccess'))).toMatchObject({
      forbidden: true,
      open: null,
      draft: null,
      thread: null,
      kept: [],
    });
  });

  it('comes back to one row after the app closed, before or after the wait ran out, sending nothing', () => {
    const closedOnSheet = reopenedApp(scheduled(opens('scheduleUnsure')));
    for (const list of [
      opens('scheduleUnsureReopened'),
      opens('scheduleUnsureReopenedWaiting'),
      closedOnSheet,
    ]) {
      expect(list).toMatchObject({ open: null, draft: null, when: false });
      const rows = ownThreads(list).filter((own) => own.draft.unsure != null);
      expect(rows.map((own) => draftLine(own.draft, own.thread))).toEqual([
        UNSURE_SCHEDULE_WORDS.en.status,
      ]);
      expect(ticks(list, 20)).toEqual(list);

      const row = reduce(list, { type: 'openThread', id: 'new-1' });
      expect(draftOf(row)).toMatchObject({ ...KEPT, unsure: { at: SCHEDULE_AT } });
    }
  });

  it('names the pending message by its subject, apart from another being written', () => {
    const waiting = reduce(scheduled(opens('scheduleUnsure')), { type: 'when', open: false });
    expect(draftTitle(draftOf(waiting))).toBe(SUBJECT);
    expect(pendingScheduleOf(waiting)).toBe(waiting.thread?.id);

    const two = run(
      opens('scheduleUnsureStill'),
      { type: 'newMessage', latestWaiting: true },
      { type: 'subject', text: 'Shuttle times' },
      { type: 'body', text: 'The last shuttle leaves at 23:30.' },
      { type: 'back' },
    );
    const titles = ownThreads(two).map((own) => draftTitle(own.draft, own.thread));
    expect(titles.slice(0, 2)).toEqual(['New message', SUBJECT]);
    const original = reduce(two, { type: 'openThread', id: pendingScheduleOf(two) ?? '' });
    expect(draftOf(original)).toMatchObject({ ...KEPT, unsure: { at: SCHEDULE_AT } });

    const refused = checked(opens('scheduleUnsureRefused'));
    expect(pendingScheduleOf(refused)).toBeNull();
    expect(draftTitle(draftOf(refused))).toBe('New message');
  });

  it('holds the check at its foot from the press of Schedule to its answer', () => {
    const waiting = scheduled(opens('scheduleUnsure'));
    expect(checkFootOf(draftOf(opens('scheduleUnsure')))).toBeNull();
    expect(checkFootOf(draftOf(waiting))).toBe('waiting');
    expect(checkFootOf(draftOf(ticks(waiting, ANSWER_SECONDS)))).toBe('unsure');
    expect(checkFootOf(draftOf(checked(opens('scheduleUnsureRefused'))))).toBe('notSent');
    expect(checkFootOf(draftOf(scheduled(opens('scheduleOffline'))))).toBe('notSent');
  });

  it('leaves New free for another message', () => {
    const other = reduce(opens('scheduleUnsureStill'), { type: 'newMessage', latestWaiting: true });
    expect(draftOf(other).body).toBe('');
    expect(other.kept[0]?.draft.unsure).toBeDefined();
  });

  it('shows the settled words of each language in the check and its row', () => {
    for (const [state, language] of [
      ['scheduleUnsureEs', 'es'],
      ['scheduleUnsureFr', 'fr'],
      ['scheduleUnsurePt', 'pt'],
    ] as const) {
      const m = opens(state);
      expect(draftLine(draftOf(m))).toBe(UNSURE_SCHEDULE_WORDS[language].status);
      expect(draftLine(draftOf(reduce(m, { type: 'checkStatus' })))).toBe(
        UNSURE_SEND_WORDS[language].checking,
      );
      expect(draftLine(draftOf(checked(m)))).toBe(UNSURE_SCHEDULE_WORDS[language].still);
    }
    const [row] = ownThreads(opens('scheduleUnsureReopenedStillPt'));
    expect(row == null ? '' : draftLine(row.draft)).toBe(
      'Ainda não se sabe se a Soirely agendou a sua mensagem.',
    );
  });

  it('links each state from the demo home', () => {
    const states = MESSAGES_BOARDS.map((board) => board.state);
    for (const state of UNSURE_SCHEDULE_STATES) expect(states).toContain(state);
  });
});

function scheduleLostNow(): Messages {
  return ticks(scheduled(opens('scheduleUnsure')), ANSWER_SECONDS);
}
