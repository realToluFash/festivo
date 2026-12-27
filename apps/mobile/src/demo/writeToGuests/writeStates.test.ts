import { describe, expect, it } from 'vitest';

import { checkFor, heldNotices, writtenTo } from './writeFlow.ts';
import { totalsOf } from './writeRules.ts';
import { BOARD_OF, STARTS, STATE_KEYS, stateHref, stateKeyOf } from './writeStates.ts';

const check = (state: keyof typeof BOARD_OF) => checkFor(STARTS[state]().flow);

describe('the states', () => {
  it('has one for each of the 44 boards', () => {
    const boards = Object.values(BOARD_OF).filter((board) => board != null);

    expect(boards).toEqual(Array.from({ length: 44 }, (_, at) => String(at + 1).padStart(2, '0')));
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
  ] as const)('opens %s with the board’s figures', (state, people, sms, whatsApp) => {
    const { people: to, smsWaits, whatsAppWaits } = check(state);

    expect([to, smsWaits, whatsAppWaits]).toEqual([people, sms, whatsApp]);
  });

  it('holds 58 texts after a send with no credits', () => {
    for (const state of ['sent-waiting', 'waiting-in-list', 'waiting'] as const)
      expect(heldNotices(STARTS[state]().flow)).toHaveLength(58);
  });

  it('has the walk-in event’s five guests and four to write to', () => {
    const { flow } = STARTS['walk-in']();

    expect(totalsOf(flow.people)).toMatchObject({ guests: 5, people: 6 });
    expect(writtenTo(flow)).toHaveLength(4);
  });
});
