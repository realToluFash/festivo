import { describe, expect, it } from 'vitest';

import {
  COMPANIONS_MOST,
  type Companion,
  HOSTS_MOST,
  type Keyed,
  added,
  blankNth,
  companionShown,
  companionsOf,
  dragTarget,
  draftOf,
  hostRemovedLine,
  hostsOf,
  isSwipe,
  kindOf,
  movedTo,
  movesOf,
  needsLine,
  nextKey,
  removedAt,
  removedLine,
  settled,
  shiftOf,
  stateOf,
  SWIPE_REVEAL,
  swipeOffset,
  swipeOpens,
  undone,
} from './repeatingListRules.ts';

const names = (items: readonly { name: string }[]) => items.map((one) => one.name);

describe('the list draft', () => {
  it('removes only the chosen item and remembers it with its place', () => {
    const draft = removedAt(draftOf(hostsOf('many')), 1, 'Mr Bayo Adeyemi');

    expect(names(draft.items)).toEqual(['Mrs Folake Adeyemi', 'Chief Emeka Okafor']);
    expect(draft.removed).toEqual({
      item: { key: 2, name: 'Mr Bayo Adeyemi' },
      at: 1,
      name: 'Mr Bayo Adeyemi',
    });
  });

  it('puts the latest removal back at its place with every value', () => {
    const companions = companionsOf('many');
    const draft = undone(removedAt(draftOf(companions), 0, 'Nadia’s guest'));

    expect(draft.items).toEqual(companions);
    expect(draft.removed).toBeNull();
  });

  it('puts it back at the end once the list has grown shorter than its place', () => {
    const once = removedAt(draftOf(hostsOf('many')), 2, 'Chief Emeka Okafor');
    const shorter = { ...once, items: once.items.slice(0, 1) };

    expect(names(undone(shorter).items)).toEqual(['Mrs Folake Adeyemi', 'Chief Emeka Okafor']);
  });

  it('brings back only the latest of two removals', () => {
    const draft = removedAt(
      removedAt(draftOf(hostsOf('many')), 0, 'Mrs Folake Adeyemi'),
      0,
      'Mr Bayo Adeyemi',
    );

    expect(names(undone(draft).items)).toEqual(['Mr Bayo Adeyemi', 'Chief Emeka Okafor']);
    expect(undone(undone(draft)).items).toEqual(undone(draft).items);
  });

  it('undoes the removal of the only item, leaving the list as it was', () => {
    const hosts = hostsOf('one');
    const emptied = removedAt(draftOf(hosts), 0, 'Mrs Folake Adeyemi');

    expect(emptied.items).toEqual([]);
    expect(undone(emptied).items).toEqual(hosts);
  });

  it('keeps Undo across an add and a move, and ends it on a save', () => {
    const removed = removedAt(draftOf(hostsOf('many')), 0, 'Mrs Folake Adeyemi');
    const later = movedTo(added(removed, { key: nextKey(removed), name: '' }, 6), 0, 1);

    expect(later.removed).toEqual(removed.removed);
    expect(settled(later).removed).toBeNull();
  });

  it('ends Undo once an added item takes the last place, so the list never passes its limit', () => {
    const removed = removedAt(draftOf(hostsOf('many')), 0, 'Mrs Folake Adeyemi');
    const full = added(removed, { key: nextKey(removed), name: '' }, 3);

    expect(full.items).toHaveLength(3);
    expect(full.removed).toBeNull();
    expect(undone(full).items).toHaveLength(3);
  });

  it('keeps Undo while a full list has a place left, and ends it with the last place', () => {
    const lists: { items: readonly Keyed[]; most: number }[] = [
      { items: hostsOf('full'), most: HOSTS_MOST },
      { items: companionsOf('full'), most: COMPANIONS_MOST },
    ];

    for (const { items, most } of lists) {
      expect(items).toHaveLength(most);
      const two = removedAt(removedAt(draftOf(items), 0, 'first'), 0, 'second');
      const below = added(two, { key: nextKey(two) }, most);
      const full = added(below, { key: nextKey(below) }, most);

      expect(below.removed).toEqual(two.removed);
      expect(undone(below).items).toHaveLength(most);
      expect(full.removed).toBeNull();
      expect(undone(full).items).toHaveLength(most);
    }
  });

  it('gives an added item a key no item and no removal has', () => {
    const removed = removedAt(draftOf(hostsOf('many')), 2, 'Chief Emeka Okafor');

    expect(nextKey(removed)).toBe(4);
    expect(nextKey(draftOf([]))).toBe(1);
  });

  it('moves one item and leaves the values attached to their items', () => {
    const companions = companionsOf('many');
    const moved = movedTo(draftOf(companions), 0, 2);

    expect(moved.items).toEqual([companions[1], companions[2], companions[0]]);
    expect(movedTo(draftOf(companions), 1, 9).items).toEqual([
      companions[0],
      companions[2],
      companions[1],
    ]);
  });
});

describe('moving without dragging', () => {
  it('offers no moves until there are two items', () => {
    expect(movesOf(0, 1)).toEqual({ up: false, down: false });
  });

  it('offers only the moves that have a destination', () => {
    expect(movesOf(0, 3)).toEqual({ up: false, down: true });
    expect(movesOf(1, 3)).toEqual({ up: true, down: true });
    expect(movesOf(2, 3)).toEqual({ up: true, down: false });
  });
});

describe('dragging', () => {
  const rows = [
    { y: 0, height: 60 },
    { y: 68, height: 60 },
    { y: 136, height: 100 },
  ];

  it('stays put until the row passes the middle of the next', () => {
    expect(dragTarget(0, 20, rows)).toBe(0);
    expect(dragTarget(0, 80, rows)).toBe(1);
    expect(dragTarget(0, 400, rows)).toBe(2);
  });

  it('moves up past the middle of the row above', () => {
    expect(dragTarget(2, -60, rows)).toBe(2);
    expect(dragTarget(2, -100, rows)).toBe(1);
    expect(dragTarget(2, -400, rows)).toBe(0);
  });

  it('steps the rows it passes aside by its span, and leaves the rest', () => {
    expect([0, 1, 2].map((at) => shiftOf(at, 0, 2, 68))).toEqual([0, -68, -68]);
    expect([0, 1, 2].map((at) => shiftOf(at, 2, 0, 108))).toEqual([108, 108, 0]);
    expect([0, 1, 2].map((at) => shiftOf(at, 1, 1, 68))).toEqual([0, 0, 0]);
  });
});

describe('swiping', () => {
  it('opens past half the button or on a flick left, and closes otherwise', () => {
    expect(swipeOpens(-SWIPE_REVEAL / 2 - 1, 0, false)).toBe(true);
    expect(swipeOpens(-20, 0, false)).toBe(false);
    expect(swipeOpens(-20, -1, false)).toBe(true);
    expect(swipeOpens(40, 0, true)).toBe(true);
    expect(swipeOpens(60, 0, true)).toBe(false);
    expect(swipeOpens(-10, 1, true)).toBe(false);
  });

  it('never moves right of rest and slows past the button', () => {
    expect(swipeOffset(30, false)).toBe(0);
    expect(swipeOffset(-50, false)).toBe(-50);
    expect(swipeOffset(-SWIPE_REVEAL - 30, false)).toBe(-SWIPE_REVEAL - 10);
  });

  it('is a swipe only when clearly across', () => {
    expect(isSwipe(-20, 4)).toBe(true);
    expect(isSwipe(-20, 18)).toBe(false);
    expect(isSwipe(-5, 0)).toBe(false);
  });
});

describe('the states and words', () => {
  it('opens each list empty, with one item, with several or at its limit', () => {
    expect(hostsOf(stateOf('empty'))).toEqual([]);
    expect(companionsOf(stateOf('one'))).toHaveLength(1);
    expect(hostsOf(stateOf(undefined))).toHaveLength(3);
    expect(hostsOf(stateOf('full'))).toHaveLength(HOSTS_MOST);
    expect(companionsOf(stateOf('full'))).toHaveLength(COMPANIONS_MOST);
    expect(kindOf('companions')).toBe('companions');
    expect(kindOf('nonsense')).toBe('hosts');
  });

  it('calls a nameless companion as the form does', () => {
    const companions: Companion[] = [
      { key: 1, name: '', diet: [], note: '' },
      { key: 2, name: 'Kunle', diet: [], note: '' },
      { key: 3, name: ' ', diet: [], note: '' },
    ];

    expect(companionShown(companions[0]!, 'Nadia', blankNth(companions, 0))).toBe('Nadia’s guest');
    expect(companionShown(companions[1]!, 'Nadia', blankNth(companions, 1))).toBe('Kunle');
    expect(companionShown(companions[2]!, 'Nadia', blankNth(companions, 2))).toBe(
      'Nadia’s guest 2',
    );
  });

  it('confirms a removal by the full name as entered, or by what was removed', () => {
    expect(removedLine('hosts', ' Chief Emeka Okafor ')).toBe('Chief Emeka Okafor removed.');
    expect(removedLine('companions', 'Kunle Bello')).toBe('Kunle Bello removed.');
    expect(removedLine('hosts', ' ')).toBe('Host removed.');
    expect(removedLine('companions', '')).toBe('Companion removed.');
  });

  it.each([
    ['en', 'Chief Emeka Okafor removed.', 'Host removed.'],
    ['es', 'Se ha quitado a Chief Emeka Okafor.', 'Se ha quitado un anfitrión.'],
    ['fr', 'Vous avez retiré Chief Emeka Okafor.', 'Vous avez retiré un hôte.'],
    ['pt', 'Removeu Chief Emeka Okafor.', 'Removeu um anfitrião.'],
  ] as const)(
    'says which host went, and that one with no name did: %s',
    (language, named, blank) => {
      expect(hostRemovedLine(language, ' Chief Emeka Okafor ')).toBe(named);
      expect(hostRemovedLine(language, ' ')).toBe(blank);
    },
  );

  it('sums up needs on one line', () => {
    expect(needsLine({ key: 1, name: '', diet: [], note: '' })).toBe('None recorded');
    expect(needsLine({ key: 1, name: '', diet: ['Halal', 'Vegan'], note: 'x' })).toBe(
      'Halal · Vegan · Private note',
    );
  });
});
