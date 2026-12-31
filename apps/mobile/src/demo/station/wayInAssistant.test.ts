import { describe, expect, it } from 'vitest';

import { lateOf, summaryOf } from '../assistant/overviewAsk.ts';
import { FLOOR_WAY_IN_STATES, floorOverviewOf } from '../floor/floorWayInBoards.ts';
import { WENT_ROW_STATES, wentOverviewOf } from '../service/HowServiceWentRowBoards.ts';
import { WAY_IN_STATES, overviewOf } from './wayInBoards.ts';
import { rowAreasOf, rowDatesOf, wayInAssistantOf } from './wayInAssistant.ts';
import type { WayInOverview } from './wayInShown.ts';

const every: readonly WayInOverview[] = [
  ...FLOOR_WAY_IN_STATES.map((state) => floorOverviewOf(state)),
  ...WAY_IN_STATES.map((state) => overviewOf(state)),
  ...WENT_ROW_STATES.map((state) => wentOverviewOf(state)),
];

const asked = (shown: WayInOverview) => {
  const overview = wayInAssistantOf(shown).start.overview;
  if (overview == null) throw new Error('No Overview answers');

  return overview;
};

describe('Assistant on the Overview the service rows sit on (sc-3983, sc-169463)', () => {
  it('is on every state, closed, and offline only under the Offline band', () => {
    for (const shown of every) {
      const { start } = wayInAssistantOf(shown);

      expect([start.off, start.open, start.area]).toEqual([false, false, 'overview']);
      expect(start.offline).toBe(shown.offline != null);
    }
  });

  it('tells a waiter from outside about the event and its dates alone', () => {
    const shown = floorOverviewOf('one_section');

    expect(summaryOf(asked(shown)).lookedAt).toEqual(['the event’s details', '2 dates']);
    expect(shown.page === 'rows' && rowAreasOf(shown)).toEqual(['overview']);
  });

  it('offers a message draft to a Lead or an Admin only', () => {
    expect(wayInAssistantOf(floorOverviewOf('org_lead')).draft.manage).toBe(true);
    expect(wayInAssistantOf(floorOverviewOf('org_waiter')).draft.manage).toBe(false);
    expect(wayInAssistantOf(floorOverviewOf('one_section')).draft.manage).toBe(false);
  });

  it('counts the dates All dates lists, the start passed once the event is on', () => {
    const shown = floorOverviewOf('one_section');

    expect(rowDatesOf(shown.now).rows.map((row) => [row.standing, row.nextUp])).toEqual([
      ['passed', false],
      ['upcoming', true],
    ]);
    expect(JSON.stringify(lateOf(asked(shown)).blocks)).toContain('wedding ends');
  });
});
