import { describe, expect, it } from 'vitest';

import { whole } from './budget.ts';
import {
  type Answer,
  type Bit,
  type Fixture,
  NOTHING_LATE,
  NOTHING_YET,
  NO_BUDGET_ACCESS,
  OVERVIEW_STATES,
  OWNER_ACCESS,
  WEDDING_FIXTURE,
  askOf,
  lateOf,
  linksIn,
  needsOf,
  overviewStart,
  summaryOf,
  whenWords,
  wordsOf,
} from './overviewAnswers.ts';

const numbers = (words: string) =>
  (words.match(/\d[\d,]*/gu) ?? []).map((n) => n.replace(/,/gu, ''));

/** sc-3986's property, as code: every number an answer says is one a resource gave, never the model's. */
function fixtureNumbers(fixture: Fixture): Set<string> {
  const zone = fixture.event.timeZone;
  const said = [
    JSON.stringify(fixture),
    ...fixture.dates.map((one) => whenWords(one.at, zone)),
    fixture.messages.nextAt == null ? '' : whenWords(fixture.messages.nextAt, zone),
    ...(fixture.budget == null
      ? []
      : [fixture.budget.low, fixture.budget.high, fixture.budget.perHead, fixture.budget.ceiling]
          .filter((one): one is number => one != null)
          .map((one) => whole(one, fixture.event.currency))),
    String(fixture.dates.length),
    String(fixture.dates.filter((one) => one.standing === 'overdue').length),
  ];

  return new Set(said.flatMap(numbers));
}

function everyNumberGiven(answer: Answer, fixture: Fixture) {
  const given = fixtureNumbers(fixture);
  const words = [wordsOf(answer), ...answer.lookedAt].join('\n');
  for (const n of numbers(words)) expect(given.has(n), `${n} in “${words}”`).toBe(true);
}

const lines = (answer: Answer) => {
  const list = answer.blocks.find((block) => block.kind === 'list');
  return list?.kind === 'list' ? list.items : [];
};
const labelOf = (line: readonly Bit[]) => line[0]?.text.trim();

describe('Summarise where we stand (sc-3992)', () => {
  const answer = summaryOf(WEDDING_FIXTURE, OWNER_ACCESS);

  it('is six lines, one per subject, in the AC’s order, each ending on its link', () => {
    expect(lines(answer).map(labelOf)).toEqual([
      'Replies:',
      'Seating:',
      'Needs:',
      'Dates:',
      'Messages:',
      'Budget:',
    ]);
    expect(linksIn(answer)).toEqual(['guests', 'seating', 'guests', 'dates', 'messages', 'budget']);
  });

  it('names the overdue dates and no later one, since the first of them is Next up', () => {
    expect(wordsOf(answer)).toContain(
      'Dates: 2 overdue, Agree the toasts and Confirm the cake, in All dates.',
    );
  });

  it('names Next up with its day and time only when nothing is overdue', () => {
    expect(wordsOf(summaryOf(NOTHING_LATE, OWNER_ACCESS))).toContain(
      'Dates: Next up: Adaeze & Tunde’s wedding starts, Thursday, Nov 5, 18:00, in All dates.',
    );
  });

  it('says every message count Messages counts, Held included', () => {
    expect(wordsOf(answer)).toContain(
      'Messages: 2 scheduled, the next on Wednesday, Nov 4, 10:00. 3 bounced, 1 not sent, 5 held: waiting for credits, in Messages.',
    );
  });

  it('reads the budget’s totals in the event’s currency', () => {
    expect(wordsOf(answer)).toContain(
      'Budget: £19,730 to £23,060 against a £22,000 ceiling, £206 a head, in Budget.',
    );
  });

  it('lists six resources in Looked at', () => {
    expect(answer.lookedAt).toEqual([
      'the event’s details',
      'counts only: 142 guests',
      'the room in numbers',
      '4 dates',
      'message counts',
      'the budget’s totals',
    ]);
  });

  it('says only numbers the six resources gave', () => {
    everyNumberGiven(answer, WEDDING_FIXTURE);
  });
});

describe('without budget.read', () => {
  const answer = summaryOf(WEDDING_FIXTURE, NO_BUDGET_ACCESS);

  it('says the budget is not shown, with no link and no figure', () => {
    const last = lines(answer).at(-1) ?? [];
    expect(last.map((bit) => bit.text).join('')).toBe('Budget: not shown with your access');
    expect(last.some((bit) => bit.kind === 'link')).toBe(false);
    expect(wordsOf(answer)).not.toMatch(/£/u);
    expect(linksIn(answer)).not.toContain('budget');
  });

  it('lists five resources in Looked at', () => {
    expect(answer.lookedAt).toHaveLength(5);
    expect(answer.lookedAt).not.toContain('the budget’s totals');
  });
});

describe('a paused event', () => {
  const paused: Fixture = {
    ...WEDDING_FIXTURE,
    event: { ...WEDDING_FIXTURE.event, status: 'paused' },
  };
  const answer = summaryOf(paused, OWNER_ACCESS);

  it('puts Overview’s Paused line first, with no link, then the six', () => {
    const [first] = answer.blocks;
    expect(first?.kind).toBe('status');
    expect(first?.kind === 'status' && first.bits.some((bit) => bit.kind === 'link')).toBe(false);
    expect(wordsOf(answer).split('\n')[0]).toMatch(/^Paused\. /u);
    expect(lines(answer)).toHaveLength(6);
  });
});

describe('a subject with nothing yet', () => {
  const answer = summaryOf(NOTHING_YET, OWNER_ACCESS);

  it('says so and keeps its link', () => {
    expect(wordsOf(answer)).toContain('Seating: no plan yet, in Seating.');
    expect(wordsOf(answer)).toContain('Budget: no costs yet, in Budget.');
    expect(linksIn(answer)).toContain('seating');
    expect(linksIn(answer)).toContain('budget');
  });
});

describe('What’s late?', () => {
  it('names the Overdue milestones earliest first, each to its area or to All dates', () => {
    const answer = lateOf(WEDDING_FIXTURE, OWNER_ACCESS);
    expect(wordsOf(answer)).toBe(
      [
        '2 dates are overdue:',
        'Agree the toasts, due Monday, Nov 2, 23:59, in Seating.',
        'Confirm the cake, due Tuesday, Nov 3, 09:00, in All dates.',
      ].join('\n'),
    );
    expect(linksIn(answer)).toEqual(['seating', 'dates']);
    everyNumberGiven(answer, WEDDING_FIXTURE);
  });

  it('with none overdue, says nothing is late and names Next up, linked', () => {
    const answer = lateOf(NOTHING_LATE, OWNER_ACCESS);
    expect(wordsOf(answer)).toBe(
      'Nothing is late. Next up: Adaeze & Tunde’s wedding starts, Thursday, Nov 5, 18:00, in All dates.',
    );
    expect(linksIn(answer)).toEqual(['dates']);
    expect(answer.lookedAt).toEqual(['the event’s details', '2 dates']);
  });
});

describe('What can’t my guests eat?', () => {
  it('answers with counts per need code, linked to Guests, never a name', () => {
    const answer = needsOf(WEDDING_FIXTURE, OWNER_ACCESS);
    expect(wordsOf(answer)).toContain('4 nut allergies, 2 coeliac');
    expect(linksIn(answer)).toEqual(['guests']);
    expect(answer.lookedAt).toEqual(['the event’s details', 'counts only: 142 guests']);
  });

  it('without guests.manage, says their needs are not shown', () => {
    const answer = needsOf(WEDDING_FIXTURE, { ...OWNER_ACCESS, guestsManage: false });
    expect(wordsOf(answer)).toBe('Their needs are not shown with your access.');
    expect(linksIn(answer)).toEqual([]);
  });
});

describe('the demo’s states', () => {
  it('route typed questions to their answer', () => {
    expect(askOf('What can’t my guests eat?')).toBe('needs');
    expect(askOf('Anything overdue?')).toBe('late');
    expect(askOf('Where do we stand?')).toBe('summarise');
    expect(askOf('What should guests wear?')).toBeNull();
  });

  it('give sc-3994’s chip only to the Owner’s empty Overview, never in Questions only', () => {
    const withChip = OVERVIEW_STATES.filter((one) => overviewStart(one).draftChip != null);
    expect(withChip).toEqual(['overviewEmptyDraft']);
    expect(overviewStart('overviewQuestionsOnly').draftChip).toBeNull();
  });
});
