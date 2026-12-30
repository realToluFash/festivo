import { describe, expect, it } from 'vitest';

import { answerOf, listOf } from './seatingRoomItems.ts';
import { crowd } from './seatingRoomSample.ts';
import { type StateKey, floorOf, startOf } from './seatingRoomStates.ts';

const listAt = (state: StateKey) => {
  const { floor } = startOf(state, 'en');

  return listOf(floor.plan!, floor);
};
const kindsAt = (state: StateKey) => {
  const kinds = listAt(state).items.map(({ kind }) => kind);

  return kinds.filter((kind, index) => kind !== kinds[index - 1]);
};

describe('what the page lists', () => {
  it.each<[StateKey, string[]]>([
    ['empty', ['noTables']],
    ['view-empty', ['noTables']],
    ['view', ['tabs', 'place']],
    ['picked', ['party', 'tabs', 'place', 'add']],
    ['found', ['result', 'found', 'result', 'tabs', 'place', 'add']],
    ['both', ['result', 'found', 'result', 'party', 'tabs', 'place', 'add']],
    ['nobody', ['result', 'nobody', 'tabs', 'place', 'add']],
    ['everyone-seated', ['everyone', 'tabs', 'place', 'add']],
    ['party-seated', ['party', 'tabs', 'place']],
  ])('%s', (state, kinds) => {
    expect(kindsAt(state)).toEqual(kinds);
  });

  it('offers those left out of a search only while they are, and nobody who matches is found', () => {
    const widens = (state: StateKey) =>
      listAt(state).items.flatMap((item) => (item.kind === 'nobody' ? [item.widens] : []));

    expect([widens('nobody-coming'), widens('nobody'), widens('unsure-included')]).toEqual([
      [true],
      [false],
      [],
    ]);
  });

  it('answers a search at its first heading with somebody under it, or where it says nobody', () => {
    const answers = (['both', 'unsure-included', 'nobody', 'picked'] as const).map((state) =>
      answerOf(listAt(state).items),
    );

    expect(answers).toEqual(['result.seated', 'result.waiting', 'nobody.nobody', null]);
  });

  it('closes each card on its last row', () => {
    const { items } = listAt('both');
    const ends = items.filter((item) => 'last' in item && item.last).map(({ kind }) => kind);
    expect(ends).toEqual(['party']);
    const viewed = listAt('view').items.filter((item) => item.kind === 'place');
    expect(viewed.map(({ first, last }) => [first, last]).filter(([a, b]) => a || b)).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('ends the seated on their last row', () => {
    const { floor } = startOf('found', 'en');
    const found = listOf(floor.plan!, {
      ...floor,
      filter: { ...floor.filter, search: 'okonkwo' },
    }).items.flatMap((item) => (item.kind === 'found' ? [item.ends] : []));

    expect(found.length).toBeGreaterThan(1);
    expect(found).toEqual(found.map((_, index) => index === found.length - 1));
  });

  it('starts the tables where the tray ends', () => {
    const { items, tabsAt } = listAt('found');
    expect(items[tabsAt]?.kind).toBe('tabs');
  });

  it('gives every row a key of its own', () => {
    const plan = crowd(1000);
    const { items } = listOf(plan, floorOf(plan, { tray: true, tab: 'all' }));
    const keys = items.map(({ kind, key }) => `${kind}.${key}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('counts the chairs held at each table', () => {
    const held = listAt('view').held;
    expect([...held.values()].reduce((sum, count) => sum + count, 0)).toBeGreaterThan(0);
  });
});
