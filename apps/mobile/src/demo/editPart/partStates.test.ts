import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { arriveAs, eventOf, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { EDIT_PART_BOARDS } from './EditPartBoards.ts';
import type { Refusal } from './partFlow.ts';
import { STATE_KEYS, startOf, stateKeyOf } from './partStates.ts';

const KEYS = STATE_KEYS.map((key) => ({ key, start: startOf(key) }));

describe('the links', () => {
  it('open on the page for a state nobody drew', () => {
    expect([stateKeyOf('zzz'), stateKeyOf(undefined), stateKeyOf('gone')]).toEqual([
      'page',
      'page',
      'gone',
    ]);
  });

  it('are each on the list of boards, at the route they name', () => {
    expect(EDIT_PART_BOARDS.map(({ state }) => state)).toEqual(STATE_KEYS);
    expect(new Set(EDIT_PART_BOARDS.map(({ title, what }) => `${title} ${what}`)).size).toBe(
      STATE_KEYS.length,
    );
    expect(existsSync(new URL('../../../app/demo/edit-part.tsx', import.meta.url))).toBe(true);
  });

  it('show every refusal, and leave each to be reached by pressing as well', () => {
    const drawn = KEYS.flatMap(({ start }) => start.opens?.flow?.refusal ?? []);
    const pressed = KEYS.flatMap(({ start }) => start.saves ?? []);
    const all: Refusal[] = ['notSaved', 'changed', 'forbidden', 'gone', 'ended', 'inUse'];

    for (const refusal of all) {
      expect(drawn).toContain(refusal);
      expect(pressed).toContain(refusal);
    }
  });

  it('change the event before its page is drawn, in a visit of their own', () => {
    const { stage, told } = startOf('hosts-last');
    arriveAs(stage, told ?? ((last) => last));

    const seen = visitNow().events[eventOf(stage)];
    expect(seen?.told.event.hosts).toEqual(['Adaeze Obi']);
    expect(Object.keys(visitNow().lists)).toEqual([]);
  });
});
