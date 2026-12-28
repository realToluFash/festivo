import { describe, expect, it } from 'vitest';

import { chipsIn, overviewChips } from '../assistant/draftMessageModel.ts';
import { areasFor } from '../doorCode/RedeemModel.ts';
import { HELD_EVENT, HELD_FIXTURE, heldAreas, heldDatesOf, heldStarts } from './heldAssistant.ts';
import { HELD_ASSISTANT_BOARDS, HELD_LEVELS, LEVEL_OF, heldBoardOf } from './heldBackModel.ts';

const linked = (level: 'view' | 'service', ask: 'summary' | 'late' = 'summary') => {
  const turn = heldStarts(level, ask).start.turns[0];
  const parts = (turn?.blocks ?? []).flatMap((block) =>
    block.kind === 'list' ? block.items.flat() : block.kind === 'para' ? block.parts : [],
  );

  return parts.flatMap((part) =>
    part.kind === 'area' ? [part.area] : part.kind === 'dates' ? ['dates'] : [],
  );
};

describe('Assistant on the bare Overview (sc-169463)', () => {
  it('reads Can view’s and Can check guests in’s outside permissions in Looked at, without message counts or the budget', () => {
    for (const level of ['view', 'checks'] as const) {
      expect(heldStarts(level, 'summary').start.turns[0]?.lookedAt).toEqual([
        'the event’s details',
        'counts only: 142 guests',
        'the room in numbers',
        '4 dates',
      ]);
    }
  });

  it('reads a service level’s event and dates alone', () => {
    expect(heldStarts('service', 'summary').start.turns[0]?.lookedAt).toEqual([
      'the event’s details',
      '4 dates',
    ]);
  });

  it('opens only the areas in the level’s navigation', () => {
    expect(heldAreas('view')).toEqual(expect.arrayContaining(['guests', 'seating', 'schedule']));
    expect(heldAreas('view')).not.toContain('messages');
    expect(heldAreas('view')).not.toContain('budget');
    expect(heldAreas('service')).toEqual(['overview']);
    expect(linked('view')).toEqual(expect.arrayContaining(['guests', 'seating', 'dates']));
    expect(linked('view')).not.toContain('messages');
    expect(linked('service')).toEqual(['dates']);
  });

  it('links Schedule from What’s late? where the level opens it, and plain text where it does not', () => {
    expect(linked('view', 'late')).toEqual(expect.arrayContaining(['schedule', 'dates']));
    expect(heldAreas('view')).toContain('schedule');
    expect(linked('service', 'late')).toEqual(expect.arrayContaining(['schedule', 'dates']));
    expect(heldAreas('service')).not.toContain('schedule');
  });

  it('opens All dates on the held event’s own dates, the ones the answer counts', () => {
    const dates = heldDatesOf(HELD_EVENT.id);

    expect(heldDatesOf('evt-diner')).toBeNull();
    expect(dates?.rows.map((row) => [row.milestone.title, row.standing, row.nextUp])).toEqual(
      HELD_FIXTURE.dates.map((date) => [date.title, date.standing, date.nextUp]),
    );
    expect(HELD_FIXTURE.dates.filter((date) => date.standing === 'overdue')).toHaveLength(2);
  });

  it('frames All dates in the level’s own navigation, never Messages or Budget', () => {
    for (const level of HELD_LEVELS) {
      const places = areasFor(LEVEL_OF[level]).filter((area) => area !== 'checkIn');

      expect(places).toEqual(heldAreas(level));
      expect(places).not.toContain('messages');
      expect(places).not.toContain('budget');
    }
    expect(areasFor(LEVEL_OF.service)).toEqual(['overview']);
  });

  it('keeps the conversation, closed, on a board that opens on All dates', () => {
    const { start } = heldStarts('view', 'dates');

    expect(start.open).toBe(false);
    expect(start.turns).toHaveLength(1);
  });

  it('shows the two question chips and no drafting chip', () => {
    const { draft, start } = heldStarts('checks', 'open');

    expect(draft.manage).toBe(false);
    expect(start.open).toBe(true);
    expect(start.area).toBe('overview');
    expect(overviewChips(chipsIn(draft))).toEqual(['summarise', 'late']);
  });

  it('is gone while Off and disabled while Unavailable', () => {
    expect(heldStarts('view', 'off').start.off).toBe(true);
    expect(heldStarts('view', 'unavailable').start.unavailable).toBe(true);
    expect(heldStarts('view', 'closed').start.open).toBe(false);
  });

  it('reads each board’s href back to its state', () => {
    expect(new Set(HELD_ASSISTANT_BOARDS.map((board) => board.href)).size).toBe(
      HELD_ASSISTANT_BOARDS.length,
    );
    const french = heldBoardOf({ over: 'night', lang: 'fr', long: '1', ask: 'late' });
    expect(french).toMatchObject({ french: true, spanish: false, ask: 'late', long: true });
  });
});
