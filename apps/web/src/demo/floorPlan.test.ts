import { describe, expect, it } from 'vitest';

import {
  type FloorRow,
  SAMPLE_LEFT_OUT,
  acceptThings,
  arrived,
  broughtBack,
  canPropose,
  colleagueAdds,
  costWords,
  discardThings,
  GOOD,
  isOpen,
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

  it('writes the cost with the credits left', () => {
    expect(costWords(1240)).toBe('A floor plan costs 40 credits · 1,240 credits left');
  });

  it('charges 40 as the proposal arrives', () => {
    const ui = arrived(floorSeedOf('floorExactly'), GOOD);

    expect(ui.floor?.credits).toBe(0);
    expect(ui.floor?.proposal?.charged).toBe(40);
    expect(ui.floor?.proposal?.leftOut).toEqual(SAMPLE_LEFT_OUT);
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
    expect(again.floor?.proposal?.charged).toBe(0);
    expect(again.floor?.credits).toBe(all.floor?.credits);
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
