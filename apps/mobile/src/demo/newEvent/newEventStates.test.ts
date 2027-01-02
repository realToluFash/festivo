import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { NEW_EVENT_BOARDS } from './NewEventBoards.ts';
import { wrongsOf } from './newEventRules.ts';
import { STATE_KEYS, cardOf, openerOf, startOf, stateKeyOf } from './newEventStates.ts';

const KEYS = STATE_KEYS.map((key) => ({ key, start: startOf(key) }));

describe('the links', () => {
  it('open on an empty form for a state, a card or an opener nobody drew', () => {
    expect([stateKeyOf('zzz'), stateKeyOf(undefined), stateKeyOf('created')]).toEqual([
      'empty',
      'empty',
      'created',
    ]);
    expect([cardOf('zzz'), cardOf('venue')]).toEqual([undefined, 'venue']);
    expect([openerOf('zzz'), openerOf('calendar')]).toEqual([null, 'calendar']);
  });

  it('are each on the list of boards, at the route they name', () => {
    expect(NEW_EVENT_BOARDS.map(({ state }) => state)).toEqual(STATE_KEYS);
    expect(new Set(NEW_EVENT_BOARDS.map(({ title }) => title)).size).toBe(STATE_KEYS.length);
    expect(existsSync(new URL('../../../app/demo/new-event.tsx', import.meta.url))).toBe(true);
  });

  it('that say something was refused have something to refuse, and those sent have nothing', () => {
    const wrong = ({ opens }: ReturnType<typeof startOf>) =>
      opens.draft == null ? null : wrongsOf(opens.draft).length > 0;

    for (const { key, start } of KEYS) {
      if (start.opens.refused) expect([key, wrong(start)]).toEqual([key, true]);
      if (start.opens.send != null || start.answers != null)
        expect([key, wrong(start)]).toEqual([key, false]);
    }
  });

  it('show every answer to Create event, and leave each to be reached by pressing as well', () => {
    const pressed = KEYS.flatMap(({ start }) => start.answers ?? []);

    expect(pressed.toSorted()).toEqual(['failed', 'readOnly']);
    expect(KEYS.flatMap(({ start }) => start.opens.send ?? [])).toContain('failed');
    expect(KEYS.flatMap(({ start }) => start.opens.shows ?? [])).toContain('readOnly');
  });
});
