import { describe, expect, it } from 'vitest';

import { checkFor, heldNotices, reduce, unsaved, writtenTo } from './writeFlow.ts';
import { totalsOf } from './writeRules.ts';
import {
  BOARD_OF,
  DRAWN_AGAIN,
  GOES_AT,
  STARTS,
  STATE_KEYS,
  stateHref,
  stateKeyOf,
} from './writeStates.ts';

const check = (state: keyof typeof BOARD_OF) => checkFor(STARTS[state]().flow);

describe('the states', () => {
  it('has one for each of the 64 boards', () => {
    const boards = [...Object.values(BOARD_OF), ...Object.values(DRAWN_AGAIN)]
      .filter((board) => board != null)
      .sort();

    expect(boards).toEqual(Array.from({ length: 64 }, (_, at) => String(at + 1).padStart(2, '0')));
    expect(Object.keys(STARTS).sort()).toEqual([...STATE_KEYS].sort());
  });

  it('opens at Messages for a name it does not have', () => {
    expect([stateKeyOf('check'), stateKeyOf('nothing'), stateKeyOf(undefined)]).toEqual([
      'check',
      'messages',
      'messages',
    ]);
    expect(stateHref('check')).toBe('/demo/write-to-guests?state=check');
  });

  it.each([
    ['check', 64, 0, 0],
    ['check-few-credits', 64, 52, 0],
    ['check-no-credits', 64, 58, 0],
    ['check-three', 64, 31, 21],
    ['check-texts-alone', 64, 58, 0],
    ['check-whatsapp-alone', 64, 0, 17],
    ['check-chosen', 3, 0, 0],
    ['check-filter', 31, 0, 0],
    ['check-one', 1, 0, 0],
    ['meal-check', 7, 0, 0],
  ] as const)('opens %s with the board’s figures', (state, people, sms, whatsApp) => {
    const { people: to, smsWaits, whatsAppWaits } = check(state);

    expect([to, smsWaits, whatsAppWaits]).toEqual([people, sms, whatsApp]);
  });

  it('holds 58 texts after a send with no credits', () => {
    for (const state of ['sent-waiting', 'waiting-in-list', 'waiting'] as const)
      expect(heldNotices(STARTS[state]().flow)).toHaveLength(58);
  });

  it('opens an edit as it is drawn: changed or not, and when it goes', () => {
    const edits = (
      [
        'edit',
        'edit-leaving',
        'edit-not-saved',
        'edit-offline',
        'edit-moved',
        'edit-moved-leaving',
      ] as const
    ).map((state) => {
      const { flow } = STARTS[state]();

      return [unsaved(flow), flow.scheduled?.goesAt, flow.messages[0]?.goesAt];
    });
    const moved = '2026-10-31T11:00:00Z';

    expect(edits).toEqual([
      [false, GOES_AT, GOES_AT],
      [true, GOES_AT, GOES_AT],
      [true, GOES_AT, GOES_AT],
      [true, GOES_AT, GOES_AT],
      [true, moved, moved],
      [true, moved, moved],
    ]);
  });

  it('opens typing to each audience with words the check would take', () => {
    const people = (
      [
        'typing-one',
        'typing-one-long-name',
        'typing-one-long-message',
        'typing-chosen',
        'typing-matching',
      ] as const
    ).map((state) => {
      const { flow, typing } = STARTS[state]();

      return [writtenTo(flow).length, typing, reduce(flow, { do: 'send' }).sheet];
    });

    expect(people).toEqual([1, 1, 1, 3, 31].map((count) => [count, 'anywhere', 'check']));
  });

  it('has the walk-in event’s five guests and four to write to', () => {
    const { flow } = STARTS['walk-in']();

    expect(totalsOf(flow.people)).toMatchObject({ guests: 5, people: 6 });
    expect(writtenTo(flow)).toHaveLength(4);
  });
});
