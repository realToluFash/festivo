import { describe, expect, it } from 'vitest';

import {
  type FloorRow,
  SAMPLE_LEFT_OUT,
  acceptThings,
  arrived,
  broughtBack,
  canPropose,
  colleagueAdds,
  chargedWords,
  clearWords,
  creditsCharged,
  discardThings,
  GOOD,
  isOpen,
  proposalCleared,
  startedAgain,
  summary,
  undoGone,
  undoneThings,
  undoOffered,
} from './floorPlan.ts';
import { FLOOR_PAGES, FLOOR_STATES, floorSeedOf, floorStateOf } from './floorPlanSeed.ts';
import { bounds, overlap } from './seating.ts';
import type { Ui } from './seatingSeed.ts';

const proposed = () => floorSeedOf('floorProposed');
const rowsOf = (ui: Ui): readonly FloorRow[] => ui.floor?.proposal?.rows ?? [];
const rowOf = (ui: Ui, id: string) => rowsOf(ui).find((row) => row.id === id);
const namesIn = (ui: Ui) => ui.plan.items.map((item) => item.name);

describe('the room proposed from a floor plan (sc-3996)', () => {
  it('fits the room and overlaps nothing in it, nor itself', () => {
    const ui = proposed();
    const tables = rowsOf(ui).flatMap((row) =>
      row.thing.what === 'table' ? [row.thing.item] : [],
    );
    const all = [...ui.plan.items, ...tables];

    for (const [index, item] of all.entries()) {
      const box = bounds(item);

      expect(box.x0 >= 0 && box.y0 >= 0, item.name).toBe(true);
      expect(box.x1 <= ui.plan.room!.w && box.y1 <= ui.plan.room!.l, item.name).toBe(true);
      expect(all.slice(index + 1).filter((other) => overlap(item, other))).toEqual([]);
    }
    expect(summary(rowsOf(ui))).toBe('9 tables, 68 seats and 5 features');
  });

  it('takes an included draft first, even at 0 credits', () => {
    const ui = arrived(floorSeedOf('floorAskNoCredits'), GOOD);

    expect(ui.floor?.allowance).toMatchObject({ included: 0, credits: 0 });
    expect(ui.floor?.proposal?.charge).toEqual({ draft: true });
  });

  it('charges 13 credits as the proposal arrives once no included draft is left', () => {
    const ui = arrived(floorSeedOf('floorExactly'), GOOD);

    expect(ui.floor?.allowance.credits).toBe(0);
    expect(ui.floor?.proposal?.charge).toEqual(creditsCharged(13, 0));
    expect(ui.floor?.proposal?.leftOut).toEqual(SAMPLE_LEFT_OUT);
  });

  it('is refused uncharged when another draft took the last included one', () => {
    const ui = arrived(floorSeedOf('floorLastDraft'), GOOD);

    expect(ui.floor?.step.at).toBe('outOfCredits');
    expect(ui.floor?.proposal).toBeNull();
    expect(ui.floor?.allowance).toMatchObject({ included: 0, credits: 4 });
  });

  it('words what was charged from its own record', () => {
    expect(chargedWords(creditsCharged(13, 1240))).toBe('Charged 13 credits · 1,240 credits left');
    expect(chargedWords(creditsCharged(13, 1))).toBe('Charged 13 credits · 1 credit left');
    expect(chargedWords({ draft: true })).toBe('Used 1 included draft');
    expect(clearWords({ draft: true })).toBe(
      'This proposal used 1 included draft. Discarding it won’t return that draft.',
    );
  });

  it('leaves out what the room already holds when the same plan is sent again', () => {
    const some = arrived(undoGone(acceptThings(proposed(), ['p1', 'p9'])), GOOD);

    expect(rowsOf(some).map((row) => row.id)).not.toContain('p1');
    expect(rowsOf(some)).toHaveLength(12);
    expect(some.floor?.proposal?.leftOut[0]?.reason).toBe(
      'it overlaps Table 4, already in the room',
    );

    const all = undoGone(acceptThings(proposed(), null));
    const again = arrived(all, GOOD);

    expect(rowsOf(again)).toEqual([]);
    expect(again.floor?.proposal?.charge).toEqual(creditsCharged(0, 240));
    expect(again.floor?.allowance).toEqual(all.floor?.allowance);
  });

  it('accepts one table and one feature, leaving the rest proposed', () => {
    const ui = acceptThings(acceptThings(proposed(), ['p9']), ['p1']);

    expect(namesIn(ui)).toEqual(['Table 1', 'Table 2', 'Table 3', 'Table 4']);
    expect(ui.plan.features?.map((one) => one.kind)).toEqual(['stage', 'exit', 'danceFloor']);
    expect(rowsOf(ui).filter(isOpen)).toHaveLength(12);
    expect(ui.bar?.words).toBe('Added Table 4.');
  });

  it('undoes exactly the last Accept and proposes its items again', () => {
    const first = acceptThings(proposed(), ['p9']);
    const second = discardThings(acceptThings(first, ['p1']), 'p5');
    const back = undoneThings(second);

    expect(namesIn(back)).toEqual(['Table 1', 'Table 2', 'Table 3']);
    expect(rowOf(back, 'p1')?.at).toBe('pending');
    expect(rowOf(back, 'p9')?.at).toBe('added');
    expect(rowOf(back, 'p5')?.at).toBe('discarded');
    expect(undoOffered(back)).toBe(false);
  });

  it('refuses alone what a colleague’s table is now in the way of', () => {
    const ui = acceptThings(colleagueAdds(proposed(), 'Table 12', 1680, 270), null);

    expect(
      rowsOf(ui)
        .filter((row) => row.at === 'refused')
        .map((row) => row.id),
    ).toEqual(['p4']);
    expect(rowOf(ui, 'p4')?.why).toBe(
      'It would now overlap Table 12, added to the room since this was proposed.',
    );
    expect(rowsOf(ui).filter((row) => row.at === 'added')).toHaveLength(13);
  });

  it('refuses alone a feature a table was moved onto, and leaves it out of the same plan sent again', () => {
    const ui = proposed();
    const moved = {
      ...ui,
      plan: {
        ...ui.plan,
        items: ui.plan.items.map((item) =>
          item.id === 't1' ? { ...item, x: 1200, y: 850 } : item,
        ),
      },
    };
    const after = acceptThings(moved, null);

    expect(
      rowsOf(after)
        .filter((row) => row.at === 'refused')
        .map((row) => [row.id, row.why]),
    ).toEqual([['p9', 'It would now overlap Table 1, changed since this was proposed.']]);
    expect(after.plan.features?.map((one) => one.kind)).not.toContain('danceFloor');

    const again = arrived(moved, GOOD).floor?.proposal;

    expect(again?.rows.map((row) => row.id)).not.toContain('p9');
    expect(again?.leftOut[0]).toEqual({
      name: 'Dance floor',
      what: '5 m × 5 m',
      reason: 'it overlaps Table 1, already in the room',
    });
  });

  it('measures a feature as it is turned', () => {
    const exit = (x: number) =>
      rowOf(acceptThings(colleagueAdds(proposed(), 'Table 12', x, 1000), ['p11']), 'p11')?.at;

    expect(exit(2250)).toBe('refused');
    expect(exit(2200)).toBe('added');
  });

  it('saves what an Accept added, and nothing when it was refused', () => {
    const busy = colleagueAdds(proposed(), 'Table 12', 1680, 270);

    expect(busy.save).toBe('saved');
    expect(acceptThings(busy, ['p1']).save).toBe('saving');
    expect(acceptThings(busy, ['p4']).save).toBe('saved');
  });

  it('speaks the proposal as it arrives, and each Accept with what it refused', () => {
    expect(arrived(floorSeedOf('floorAsk'), GOOD).spoken).toBe(
      '9 tables, 68 seats and 5 features.',
    );
    const refusal =
      'Table 7 was not added. It would now overlap Table 12, added to the room since this was proposed.';
    const busy = colleagueAdds(proposed(), 'Table 12', 1680, 270);

    expect(acceptThings(busy, ['p4']).spoken).toBe(refusal);
    expect(acceptThings(busy, null).spoken).toBe(`Added 8 tables and 5 features. ${refusal}`);
  });

  it.each(['Table 8', 'TABLE  8', 'Táble 8'])('refuses alone a name taken since, as %s', (name) => {
    const ui = acceptThings(colleagueAdds(proposed(), name, 2130, 880), ['p5']);

    expect(rowOf(ui, 'p5')?.why).toBe(`This plan already has a table called ${name}.`);
    expect(undoOffered(ui)).toBe(false);
  });

  it('refuses a table and a feature outside a room made smaller since', () => {
    const ui = proposed();
    const smaller = { ...ui, plan: { ...ui.plan, room: { ...ui.plan.room!, w: 2200 } } };
    const after = acceptThings(smaller, ['p5', 'p13']);

    expect(rowOf(after, 'p5')?.why).toBe('It would now fall outside the room.');
    expect(rowOf(after, 'p13')?.why).toBe('It would now fall outside the room.');
  });
});

describe('one floor-plan proposal at a time (#215353)', () => {
  it('waits while an item is undecided or refused alone', () => {
    expect(canPropose(proposed())).toBe(false);
    const refused = acceptThings(colleagueAdds(proposed(), 'Table 12', 1680, 270), null);

    expect(canPropose(undoGone(refused))).toBe(false);
    expect(canPropose(undoGone(discardThings(refused, 'p4')))).toBe(true);
  });

  it('waits for the last Accept’s Undo, then comes back', () => {
    const all = acceptThings(proposed(), null);

    expect(canPropose(all)).toBe(false);
    expect(canPropose(undoGone(all))).toBe(true);
    expect(canPropose(undoneThings(all))).toBe(false);
  });

  it('is back at once after Discard with no Undo offered, but not with one', () => {
    expect(canPropose(discardThings(proposed(), null))).toBe(true);
    expect(canPropose(discardThings(acceptThings(proposed(), ['p1']), null))).toBe(false);
  });

  it('goes again when a discarded item is brought back', () => {
    expect(canPropose(broughtBack(discardThings(proposed(), null), 'p1'))).toBe(false);
  });

  it('is back with everything left out or nothing seen', () => {
    expect(canPropose(floorSeedOf('floorAllLeftOut'))).toBe(true);
    expect(canPropose(floorSeedOf('floorNothing'))).toBe(true);
  });
});

describe('Start again (#218499)', () => {
  it('asks while an item is undecided or refused alone, and clears at once when none is', () => {
    const refused = undoGone(acceptThings(colleagueAdds(proposed(), 'Table 12', 1680, 270), null));

    for (const ui of [proposed(), refused]) {
      expect(startedAgain(ui).asking).toEqual({ kind: 'clearProposal' });
      expect(startedAgain(ui).floor).toBe(ui.floor);
    }
    const cleared = startedAgain(undoGone(acceptThings(proposed(), null)));

    expect(cleared.asking).toBeNull();
    expect(cleared.floor?.proposal).toBeNull();
  });

  it('does nothing while Undo is offered, and asks again once Undo proposes the items', () => {
    const all = acceptThings(proposed(), null);

    expect(startedAgain(all)).toBe(all);
    expect(startedAgain(undoneThings(all)).asking).toEqual({ kind: 'clearProposal' });
  });

  it('keeps what was added and what was charged', () => {
    const some = undoGone(acceptThings(proposed(), ['p1', 'p9']));
    const cleared = proposalCleared(some);

    expect(cleared.plan).toBe(some.plan);
    expect(cleared.floor?.allowance).toBe(some.floor?.allowance);
    expect(cleared.floor?.step).toEqual({ at: 'idle' });
  });
});

describe('its states', () => {
  it('links every state from the demo’s home once', () => {
    const states = FLOOR_PAGES.flatMap((page) => page.states).map((one) =>
      floorStateOf(new URL(one.to, 'https://demo.test').searchParams.get('state')),
    );

    expect(states).toEqual(Object.keys(FLOOR_STATES));
  });

  it('reads no state from another word', () => {
    expect(floorStateOf('toString')).toBeNull();
    expect(floorStateOf(null)).toBeNull();
  });
});
