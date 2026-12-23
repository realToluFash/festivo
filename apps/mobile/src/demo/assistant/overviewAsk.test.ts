import { describe, expect, it } from 'vitest';

import { AREAS } from '../events/EventsSample.ts';
import { type Block, type Part, areaActions, partWords } from './assistantModel.ts';
import { DM, chipsIn, draftChips, overviewChips } from './draftMessageModel.ts';
import {
  GUESTS_ONLY_ACCESS,
  NO_BUDGET_ACCESS,
  NOTHING_LATE,
  OVERVIEW_STATES,
  OWNER_ACCESS,
  PAUSED,
  WEDDING_FIXTURE,
  lateOf,
  lookedAtOf,
  overviewStarts,
  overviewTurnOf,
  summaryOf,
} from './overviewAsk.ts';

const owner = { fixture: WEDDING_FIXTURE, access: OWNER_ACCESS };

function items(blocks: readonly Block[]): (readonly Part[])[] {
  return blocks.flatMap((block) => (block.kind === 'list' ? block.items : [block.parts]));
}

function actions(blocks: readonly Block[]): string[][] {
  return items(blocks).map((parts) => areaActions(parts, AREAS).map((one) => one.label));
}

const words = (parts: readonly Part[]) => parts.map((part) => partWords(part, {})).join('');

describe('Summarise where we stand on the app’s Overview (sc-147479)', () => {
  it('gives an Owner six lines, each followed by its action, and six in Looked at', () => {
    const turn = summaryOf(owner);

    expect(actions(turn.blocks)).toEqual([
      ['Guests'],
      ['Seating'],
      ['Guests'],
      ['All dates'],
      ['Messages'],
      ['Budget'],
    ]);
    expect(turn.lookedAt).toEqual([
      'the event’s details',
      'counts only: 142 guests',
      'the room in numbers',
      '4 dates',
      'message counts',
      'the budget’s totals',
    ]);
  });

  it('says the budget is not shown without budget.read, with no action, and reads five', () => {
    const turn = summaryOf({ fixture: WEDDING_FIXTURE, access: NO_BUDGET_ACCESS });
    const last = items(turn.blocks).at(-1) ?? [];

    expect(words(last)).toBe('Budget: not shown with your access');
    expect(areaActions(last, AREAS)).toEqual([]);
    expect(turn.lookedAt).toHaveLength(5);
    expect(turn.lookedAt).not.toContain('the budget’s totals');
  });

  it('reads three resources for a member with only events.read and guests.read, never a guest list', () => {
    expect(
      lookedAtOf(WEDDING_FIXTURE, GUESTS_ONLY_ACCESS, [
        'event',
        'guests',
        'seating',
        'dates',
        'messages',
        'budget',
      ]),
    ).toEqual(['the event’s details', 'counts only: 142 guests', '4 dates']);
  });

  it('puts a paused event’s status line first, with no action', () => {
    const turn = summaryOf({ fixture: PAUSED, access: OWNER_ACCESS });
    const first = turn.blocks[0];

    expect(first?.kind).toBe('para');
    if (first?.kind !== 'para') return;
    expect(words(first.parts)).toMatch(/^Paused\./u);
    expect(areaActions(first.parts, AREAS)).toEqual([]);
  });

  it('keeps every line plain text, with no markup', () => {
    for (const parts of items(summaryOf(owner).blocks)) expect(words(parts)).not.toMatch(/[*<]/u);
  });
});

describe('What’s late? on the app’s Overview', () => {
  it('lists two overdue dates, each followed by its area or All dates', () => {
    const turn = lateOf(owner);

    expect(actions(turn.blocks)).toEqual([[], ['Seating'], ['All dates']]);
    expect(turn.lookedAt).toEqual(['the event’s details', '4 dates']);
  });

  it('says nothing is late, with Next up and its action', () => {
    const turn = lateOf({ fixture: NOTHING_LATE, access: OWNER_ACCESS });

    expect(words(items(turn.blocks)[0] ?? [])).toMatch(/^Nothing is late\. Next up:/u);
    expect(actions(turn.blocks)).toEqual([['All dates']]);
  });
});

describe('Overview’s chips and states', () => {
  it('answers each chip’s words, and leaves any other question to the assistant', () => {
    expect(overviewTurnOf(DM.summarise, owner, 'overview')?.lookedAt).toHaveLength(6);
    expect(overviewTurnOf(DM.late, owner, 'overview')?.question).toBe(DM.late);
    expect(overviewTurnOf('Who hasn’t replied yet?', owner, 'overview')).toBeNull();
    expect(overviewTurnOf('Where is Ngozi seated?', owner, 'overview')).toBeNull();
    expect(overviewTurnOf(DM.summarise, null, 'overview')).toBeNull();
  });

  it('answers only on Overview: the same question in another area, or off the areas, is the assistant’s', () => {
    for (const askedIn of ['guests', 'budget', 'messages', null] as const) {
      expect(overviewTurnOf(DM.summarise, owner, askedIn)).toBeNull();
      expect(overviewTurnOf(DM.late, owner, askedIn)).toBeNull();
    }
  });

  it('shows both question chips first, in Explains only and Questions only, with no drafting chip', () => {
    for (const state of ['explainsOnly', 'questionsOnly', 'questionsOnlyAsk'] as const) {
      const { draft } = overviewStarts(state);

      expect(overviewChips(chipsIn(draft))).toEqual(['summarise', 'late']);
      expect(draftChips(chipsIn(draft))).toEqual([]);
    }
  });

  it('offers Credits in Questions only to billing.manage, Ask an owner to anyone else', () => {
    expect(overviewStarts('questionsOnly').start.questionsOnly?.canBuy).toBe(true);
    expect(overviewStarts('questionsOnlyAsk').start.questionsOnly?.canBuy).toBe(false);
  });

  it('draws every state on Overview, the answered ones with their one turn', () => {
    for (const state of OVERVIEW_STATES) {
      const { start, draft } = overviewStarts(state);

      expect(start.area).toBe('overview');
      expect(start.open).toBe(true);
      expect(draft.area).toBe('overview');
      expect(start.turns.length).toBe(
        ['summary', 'noBudget', 'late', 'nothingLate', 'paused'].includes(state) ? 1 : 0,
      );
    }
    expect(overviewStarts('offline').start.offline).toBe(true);
  });
});

describe('All dates as a place for the link rule (sc-147479)', () => {
  it('gives a link to All dates its action, in every area, beside an area’s', () => {
    const parts: Part[] = [
      { kind: 'text', text: 'See ' },
      { kind: 'dates', text: 'the dates' },
      { kind: 'text', text: ' and ' },
      { kind: 'area', area: 'guests', text: 'Guests' },
    ];

    expect(areaActions(parts, AREAS)).toEqual([
      { area: 'dates', label: 'All dates' },
      { area: 'guests', label: 'Guests' },
    ]);
    expect(areaActions(parts, [])).toEqual([{ area: 'dates', label: 'All dates' }]);
  });
});
