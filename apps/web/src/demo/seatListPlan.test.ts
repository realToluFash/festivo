import { describe, expect, it } from 'vitest';

import { NO_CHOICES, checkList, readList } from './seatList.ts';
import { listUndone, planChanges, seatedFromList } from './seatListPlan.ts';
import {
  LIST_PAGES,
  LISTS,
  changedPlan,
  listSeedOf,
  listStart,
  worldIn,
} from './seatListSample.ts';
import { LIST_SEATING_KEYS, LIST_STATES } from './seatListStates.ts';
import type { Plan } from './seating.ts';
import type { Ui } from './seatingSeed.ts';

const wedding = (): Ui => listStart('box', null).ui;

function seat(ui: Ui, text: string) {
  const world = worldIn(ui);
  const read = readList(text, world);
  const check = checkList(read, NO_CHOICES, world);

  return { ...seatedFromList(ui.plan, ui.tray, check), check, read };
}
const at = (plan: Plan, name: string): string[] =>
  plan.items.flatMap((item) => item.chairs.flatMap((one) => (one.who === name ? [item.id] : [])));

describe('one save', () => {
  it('seats a party side by side, moves people, and takes them out of Without a seat', () => {
    const ui = wedding();
    const { plan, tray } = seat(ui, 'Table 10\nKwame Mensah\nZoe Martin\nTable 8\nInês Duarte');
    const chairs = plan.items.find((item) => item.id === 't10')?.chairs.map((one) => one.who);

    expect(chairs?.slice(0, 3)).toEqual(['Kwame Mensah', 'Guest of Kwame Mensah', 'Zoe Martin']);
    expect(at(plan, 'Zoe Martin')).toEqual(['t10']);
    expect(at(plan, 'Rui Duarte')).toEqual(['t8']);
    expect(tray.map((party) => party.id)).not.toContain('kwame');
    expect(tray).toHaveLength(ui.tray.length - 2);
  });

  it('leaves a guest waiting when only their companion is on the list', () => {
    const { plan, tray } = seat(wedding(), 'Table 10\nRui Duarte');

    expect(at(plan, 'Rui Duarte')).toEqual(['t10']);
    expect(tray.find((party) => party.id === 'ines')).toMatchObject({
      name: 'Inês Duarte',
      companions: [],
    });
  });

  it('lets two people change places between two full tables', () => {
    const { plan } = seat(wedding(), 'Table 1\nNgozi Okeke\nTable 2\nIke Nwosu');

    expect(at(plan, 'Ngozi Okeke')).toEqual(['t1']);
    expect(at(plan, 'Ike Nwosu')).toEqual(['t2']);
  });
});

describe('Undo', () => {
  it('puts everyone back, moves included', () => {
    const ui = wedding();
    const { plan, moves } = seat(ui, 'Table 10\nKwame Mensah\nZoe Martin\nInês Duarte');
    const undone = listUndone(plan, { plan: ui.plan, tray: ui.tray, moves });

    expect(undone.plan).toEqual(ui.plan);
    expect(undone.tray).toEqual(ui.tray);
    expect(undone).toMatchObject({ back: 5, stays: [] });
  });

  it('keeps and names whoever cannot go back', () => {
    expect(listSeedOf('fromListUndoneSome').bar?.words).toBe(
      'Undone. 11 people are back where they were. Marta Silva stays at Table 3. Someone has changed their seat since. Zoe Martin stays at Table 10. Someone has taken the chair at Table 8 since.',
    );
  });

  it('keeps someone whose old chair is held by a person of this list who had to stay', () => {
    const ui = wedding();
    const { plan, moves } = seat(
      ui,
      'Table 6\nIke Nwosu\nTable 1\nNgozi Okeke\nTable 10\nMarta Silva',
    );
    const old = moves.find((move) => move.who === 'Ngozi Okeke')?.was;
    const taken: Plan = {
      ...plan,
      items: plan.items.map((item) => ({
        ...item,
        chairs: item.chairs.map((chair, index) =>
          item.id === old?.table && index === old.chair
            ? { state: 'taken' as const, who: 'Hugo Lambert', party: 'hugo' }
            : chair,
        ),
      })),
    };
    const undone = listUndone(taken, { plan: ui.plan, tray: ui.tray, moves });

    expect(undone.stays.map((one) => [one.who, one.at, one.taken])).toEqual([
      ['Ngozi Okeke', 'Table 1', 'Table 2'],
      ['Ike Nwosu', 'Table 6', 'Table 1'],
    ]);
    expect(undone.back).toBe(1);
    expect(at(undone.plan, 'Marta Silva')).toEqual([]);
  });
});

describe('the plan changed since the review', () => {
  const changes = (text: string) => {
    const ui = wedding();
    const { read, check } = seat(ui, text);
    const world = worldIn(changedPlan(ui));

    return planChanges(read, check, checkList(readList(text, world), NO_CHOICES, world));
  };

  it('names only what this list touches', () => {
    expect(changes(LISTS.main).map((one) => one.kind)).toEqual(['filled', 'renamed', 'notComing']);
    expect(changes('Table 7\nMarta Silva')).toEqual([]);
  });
});

describe('the states', () => {
  it('starts every state, each linked from the demo’s home', () => {
    for (const state of LIST_STATES) expect(() => listStart(state, null)).not.toThrow();
    for (const state of LIST_SEATING_KEYS) expect(() => listSeedOf(state)).not.toThrow();
    expect(LIST_PAGES.flatMap((page) => page.states)).toHaveLength(LIST_STATES.length);
    expect(LIST_STATES.length + LIST_SEATING_KEYS.length).toBe(42);
  });

  it('comes back to Seating with the boards’ words', () => {
    const said = (state: Parameters<typeof listSeedOf>[0]) => listSeedOf(state).bar?.words;

    expect(said('fromListSeated')).toBe('Seated 13 guests at 4 tables. 2 lines left out.');
    expect(said('fromListUndone')).toBe('Undone. 13 people are back where they were.');
    expect(said('fromListExampleSeated')).toBe('Seated 4 guests at 2 tables. 2 lines left out.');
    expect(said('fromListHeadingOutSeated')).toBe('Seated 3 guests at 1 table. 3 lines left out.');
  });
});
