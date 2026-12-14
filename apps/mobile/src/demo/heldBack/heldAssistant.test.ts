import { describe, expect, it } from 'vitest';

import { chipsIn, overviewChips } from '../assistant/draftMessageModel.ts';
import { heldAreas, heldStarts } from './heldAssistant.ts';
import { HELD_ASSISTANT_BOARDS, heldBoardOf } from './heldBackModel.ts';

const linked = (level: 'view' | 'service') => {
  const turn = heldStarts(level, 'summary').start.turns[0];
  const parts = (turn?.blocks ?? []).flatMap((block) =>
    block.kind === 'list' ? block.items.flat() : block.kind === 'para' ? block.parts : [],
  );

  return parts.flatMap((part) =>
    part.kind === 'area' ? [part.area] : part.kind === 'dates' ? ['dates'] : [],
  );
};

describe('Assistant on the bare Overview (sc-169463)', () => {
  it('reads Can view’s permissions in Looked at, without the budget', () => {
    expect(heldStarts('view', 'summary').start.turns[0]?.lookedAt).toEqual([
      'the event’s details',
      'counts only: 142 guests',
      'the room in numbers',
      '4 dates',
      'message counts',
    ]);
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
    expect(linked('view')).toEqual(
      expect.arrayContaining(['guests', 'seating', 'dates', 'messages']),
    );
    expect(linked('service')).toEqual(['dates']);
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
