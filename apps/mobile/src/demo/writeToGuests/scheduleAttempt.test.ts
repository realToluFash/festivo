import { describe, expect, it } from 'vitest';

import { attemptRow, endedLines, missedIsWrong } from './scheduleAttempt.ts';
import { type Act, type Flow, doneMessages, listedDrafts, looksOwed, reduce } from './writeFlow.ts';
import { type StateKey, GOES_AT, STARTS, STATE_KEYS } from './writeStates.ts';
import { LANGUAGES, speechIn } from './writeWords.ts';

const run = (flow: Flow, ...acts: readonly Act[]) => acts.reduce(reduce, flow);
const at = (state: StateKey) => STARTS[state]().flow;
const LOOK: readonly Act[] = [{ do: 'checkStatus' }, { do: 'checked' }];
const SCHEDULE: Act = { do: 'schedule', goesAt: GOES_AT };

describe('a schedule whose reply was lost (sc-219202)', () => {
  it('waits on its sheet, then says so in the check with everything kept', () => {
    const before = at('schedule-lost');
    const waiting = run(before, SCHEDULE);
    expect([waiting.sheet, waiting.attempt?.state]).toEqual(['when', 'waiting']);
    const unsure = run(waiting, { do: 'sheet', sheet: 'check' }, { do: 'unanswered' });

    expect(unsure).toMatchObject({
      sheet: 'check',
      attempt: { state: 'unsure', goesAt: GOES_AT },
      written: before.written,
      messages: [],
    });
  });

  it.each(['schedule-waiting', 'schedule-unsure'] as const)(
    'cannot be changed, sent or scheduled again: %s',
    (state) => {
      const flow = at(state);
      const tried: readonly Act[] = [
        { do: 'write', part: { title: 'Other' } },
        { do: 'send' },
        { do: 'confirm', at: GOES_AT, without: null },
        { do: 'confirm', at: GOES_AT, without: ['email'] },
        SCHEDULE,
        { do: 'sheet', sheet: 'when' },
        { do: 'sheet', sheet: 'to' },
      ];

      for (const one of tried) expect(run(flow, one)).toBe(flow);
    },
  );

  it('goes to its own row when left, beside another draft, and comes back to its check', () => {
    const open = at('schedule-unsure');
    const listed = run(
      open,
      { do: 'edit' },
      { do: 'new' },
      { do: 'write', part: { wire: 'Another' } },
      { do: 'list' },
    );
    expect(listed.page.kind).toBe('list');
    expect(listed.drafts.map(({ attempt }) => attempt?.state)).toEqual([undefined, 'unsure']);
    const id = listed.drafts[1]?.id ?? '';
    const again = run(listed, { do: 'openDraft', id });
    expect(again).toMatchObject({ sheet: 'check', attempt: open.attempt, written: open.written });
    const found = run(again, ...LOOK, ...LOOK);

    expect(found.messages).toHaveLength(1);
    expect(found.drafts.map(({ written }) => written.wire)).toEqual(['Another']);
  });

  it('hears that no reply came while its row is in the list', () => {
    const left = run(at('schedule-waiting'), { do: 'sheet', sheet: 'check' }, { do: 'edit' });
    expect(left.drafts[0]?.attempt?.state).toBe('waiting');

    expect(run(left, { do: 'unanswered' }).drafts[0]?.attempt?.state).toBe('unsure');
  });

  describe('left while Check status looks (D9)', () => {
    const LEAVE: readonly Act[] = [{ do: 'checkStatus' }, { do: 'edit' }];
    const DONE: Act = { do: 'checked' };
    const open = (flow: Flow) => run(flow, { do: 'openDraft', id: flow.drafts[0]?.id ?? '' });

    it('is still looking as its row is opened again, and no second check begins', () => {
      const left = run(at('schedule-unsure'), ...LEAVE);
      expect([left.page.kind, left.drafts[0]?.attempt?.state]).toEqual(['list', 'looking']);
      const again = open(left);
      expect(again).toMatchObject({ sheet: 'check', attempt: { state: 'looking' } });

      expect(run(again, { do: 'checkStatus' })).toBe(again);
      expect(looksOwed(again)).toEqual(looksOwed(left));
      expect(looksOwed(again)).toHaveLength(1);
    });

    it('keeps that it could not tell, with the time, for the row', () => {
      const done = run(at('schedule-unsure'), ...LEAVE, DONE);
      expect([done.page.kind, done.sheet, looksOwed(done)]).toEqual(['list', null, []]);

      expect(open(done)).toMatchObject({
        sheet: 'check',
        attempt: { state: 'unsure', tries: 1, goesAt: GOES_AT },
      });
    });

    it('leaves a separate draft as it is while the record takes the row’s place', () => {
      const writing = run(
        at('schedule-unsure'),
        ...LOOK,
        ...LEAVE,
        { do: 'new' },
        { do: 'write', part: { wire: 'Another' } },
      );
      const done = run(writing, DONE);

      expect(done).toMatchObject({
        page: { kind: 'compose' },
        sheet: null,
        attempt: null,
        written: writing.written,
        drafts: [],
        messages: [{ state: 'scheduled', goesAt: GOES_AT }],
      });
      expect(done.messages).toHaveLength(1);
    });

    it('keeps a refusal for the row, and one Schedule then makes one record', () => {
      const done = run(at('schedule-unsure-refused'), ...LEAVE, DONE);
      const missed = { why: 'refused', goesAt: GOES_AT };
      expect([done.page.kind, done.drafts[0]?.attempt, done.drafts[0]?.missed]).toEqual([
        'list',
        undefined,
        missed,
      ]);
      const again = open(done);
      expect(again).toMatchObject({ sheet: 'check', attempt: null, missed });

      expect(run(again, SCHEDULE)).toMatchObject({ messages: [{ goesAt: GOES_AT }], drafts: [] });
    });

    it('refuses a host who has lost access only as the row is opened', () => {
      const done = run(at('schedule-no-access'), ...LEAVE, DONE);
      expect([done.denied, looksOwed(done)]).toEqual([false, []]);

      expect(open(done).denied).toBe(true);
    });

    it('gives each of two checks its own answer', () => {
      const first = run(at('schedule-unsure'), ...LEAVE);
      const other = { ...at('schedule-unsure-refused'), made: first.made, drafts: first.drafts };
      const both = run(other, ...LEAVE);
      expect(looksOwed(both)).toHaveLength(2);
      const one = run(both, DONE);
      expect(one.drafts.map(({ attempt }) => attempt?.state)).toEqual(['looking', 'unsure']);

      expect(run(one, DONE).drafts.map(({ missed }) => missed?.why)).toEqual([
        'refused',
        undefined,
      ]);
    });

    it('keeps the row beside an open check in step with it', () => {
      const again = open(run(at('schedule-unsure'), ...LEAVE));
      const row = (flow: Flow) => listedDrafts(flow).map(({ attempt }) => attempt?.state);

      expect([row(again), row(run(again, DONE))]).toEqual([['looking'], ['unsure']]);
    });
  });

  it('finds the original after a check that could not tell', () => {
    const still = run(at('schedule-unsure'), ...LOOK);
    expect(still.attempt).toMatchObject({ state: 'unsure', tries: 1 });
    const found = run(still, ...LOOK);

    expect([found.attempt, found.messages]).toEqual([
      null,
      [expect.objectContaining({ state: 'scheduled', goesAt: GOES_AT })],
    ]);
  });

  it.each([
    ['schedule-unsure-sent', 'sent', undefined],
    ['schedule-unsure-cancelled', 'ended', 'cancelled'],
    ['schedule-unsure-nobody', 'ended', 'nobody'],
    ['schedule-unsure-too-late', 'ended', 'tooLate'],
    ['schedule-unsure-finished', 'ended', 'finished'],
  ] as const)('opens the one record as it now is: %s', (state, is, why) => {
    const found = run(at(state), ...LOOK);

    expect(doneMessages(found)).toHaveLength(1);
    expect(found.messages[0]).toMatchObject({ state: is, ...(why && { ended: { why } }) });
    expect(found.page).toEqual({ kind: 'message', id: found.messages[0]?.id });
    expect(found.drafts).toEqual([]);
  });

  it('gives Send and Later back after a refusal, and one Schedule then makes one record', () => {
    const refused = run(at('schedule-unsure-refused'), ...LOOK);
    expect(refused).toMatchObject({
      sheet: 'check',
      attempt: null,
      missed: { why: 'refused', goesAt: GOES_AT },
    });

    expect(run(refused, SCHEDULE).messages).toHaveLength(1);
  });

  it('never leaves offline: nothing to check, and the next Schedule goes', () => {
    const offline = run(at('schedule-offline'), SCHEDULE);
    expect(offline).toMatchObject({
      sheet: 'check',
      attempt: null,
      missed: { why: 'offline', goesAt: GOES_AT },
      messages: [],
    });

    expect(run(offline, SCHEDULE).messages).toHaveLength(1);
  });

  it('says a kept time is wrong only once it is', () => {
    const wrong = (state: StateKey) =>
      missedIsWrong(speechIn('en'), run(at(state), ...LOOK).missed);

    expect([wrong('schedule-unsure-refused'), wrong('schedule-unsure-refused-past')]).toEqual([
      false,
      true,
    ]);
  });

  it.each(LANGUAGES)('has each line in the reader’s language: %s', (language) => {
    const speech = speechIn(language);
    const lines = STATE_KEYS.filter((key) => key.startsWith('schedule-')).flatMap((key) => {
      const flow = at(key);
      const attempts = [flow.attempt, ...flow.drafts.map((one) => one.attempt)];
      const ended = run(flow, ...LOOK).messages.flatMap((one) => one.ended ?? []);

      return [
        ...attempts.flatMap((one) => (one?.goesAt == null ? [] : [attemptRow(speech, one).said])),
        ...ended.flatMap((one) => endedLines(speech, one)),
      ];
    });

    expect(lines.length).toBeGreaterThan(15);
    for (const line of lines) expect(line).not.toMatch(/eventMessages|writing\.|\{\{/u);
  });
});
