import { describe, expect, it } from 'vitest';

import { asMenuNeeds } from './menuNeeds.ts';

const ROW = {
  kind: 'allergen',
  code: 'gluten',
  count: 3,
  names: null,
  courses: [
    { course: 'c1', name: 'Starter', answer: 'same', dish: 'Pepper soup', suits: false },
    { course: 'c2', name: 'Main', answer: 'choose', suits: 0 },
  ],
};

describe('asMenuNeeds', () => {
  it('keeps a withheld name apart from nobody, and each kind of course line', () => {
    const needs = asMenuNeeds({
      coming: 48,
      names: false,
      rows: [ROW],
      other: { count: 2, people: null },
    });

    expect(needs).toEqual({
      coming: 48,
      names: false,
      rows: [
        {
          need: { kind: 'allergen', code: 'gluten' },
          count: 3,
          names: null,
          courses: ROW.courses,
        },
      ],
      other: { count: 2, people: null },
    });
  });

  it('drops a need it has no word for, and refuses a shape it does not know', () => {
    expect(asMenuNeeds({ coming: 1, rows: [{ ...ROW, code: 'kiwi' }] })?.rows).toEqual([]);
    expect(asMenuNeeds({ coming: 1 })).toBeNull();
    expect(asMenuNeeds(undefined)).toBeNull();
  });
});
