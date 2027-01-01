import { describe, expect, it } from 'vitest';

import { findDemos } from './findDemo.ts';

const PAGES = [
  {
    page: '190493 · The shared page pattern (sc-190494)',
    boards: [
      { title: 'Populated', what: 'Two groups of section cards' },
      { title: 'Empty', what: 'One primary action' },
    ],
  },
  {
    page: '30 · Guests',
    boards: [
      { title: 'Empty', what: 'No guests yet' },
      { title: 'Zoë’s page', what: 'One guest' },
    ],
  },
];

const found = (typed: string) =>
  findDemos(PAGES, typed).map(({ page, boards }) => [page, boards.map(({ title }) => title)]);

describe('finding a demo by name', () => {
  it('lists everything until something is typed', () => {
    expect(findDemos(PAGES, '  ')).toBe(PAGES);
  });

  it('keeps every state of a page found by its name or its story', () => {
    const pattern = [['190493 · The shared page pattern (sc-190494)', ['Populated', 'Empty']]];

    expect(found('Shared page pattern')).toEqual(pattern);
    expect(found('sc-190494')).toEqual(pattern);
  });

  it('narrows to one state when its name is typed too', () => {
    expect(found('pattern empty')).toEqual([
      ['190493 · The shared page pattern (sc-190494)', ['Empty']],
    ]);
  });

  it('reads past accents and the shape of an apostrophe', () => {
    expect(found("zoe's")).toEqual([['30 · Guests', ['Zoë’s page']]]);
    expect(found('zoe‘s')).toEqual([['30 · Guests', ['Zoë’s page']]]);
  });

  it('finds nothing for words no demo holds', () => {
    expect(found('pattern guests')).toEqual([]);
  });
});
