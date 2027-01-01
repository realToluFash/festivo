import { describe, expect, it } from 'vitest';

import { chipsIn, overviewChips } from '../assistant/draftMessageModel.ts';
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

const chips = (shown: WayInOverview) => overviewChips(chipsIn(wayInAssistantOf(shown).draft));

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

  it('lets a Lead, an Admin and Can edit draft a message, and no other level', () => {
    for (const shown of every) {
      expect(wayInAssistantOf(shown).draft.manage).toBe(
        ['Lead', 'Admin', 'Can edit'].includes(shown.role),
      );
    }
  });

  it('offers the reminder the day before and no drafting chip once the first day begins', () => {
    const reminded = ['summarise', 'late', 'reminder'];

    expect(chips(floorOverviewOf('org_day_before'))).toEqual(reminded);
    expect(chips(overviewOf('org_day_before'))).toEqual(reminded);
    for (const shown of [
      floorOverviewOf('org_lead'),
      floorOverviewOf('org_admin'),
      wentOverviewOf('ended'),
      wentOverviewOf('notEnded'),
    ]) {
      expect(chips(shown)).toEqual(['summarise', 'late']);
    }
  });

  it('offers Can edit the thank-you once the event is over', () => {
    expect(chips(wentOverviewOf('finished'))).toEqual(['summarise', 'late', 'thanks']);
  });

  it('never names a next message already behind the board’s own moment', () => {
    for (const shown of every) {
      const { nextAt, scheduled } = asked(shown).fixture.messages;

      expect(nextAt == null || Date.parse(nextAt) > shown.now.getTime()).toBe(true);
      expect(scheduled > 0).toBe(nextAt != null);
    }
    expect(JSON.stringify(summaryOf(asked(wentOverviewOf('finished'))).blocks)).toContain(
      'none scheduled',
    );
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
