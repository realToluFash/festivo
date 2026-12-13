import type { EventMenu } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { afterChange, allRows, costCourses, planSave, refusedRows } from './menuCosts.ts';

const ngn = (amount: string) => ({ amount, currency: 'NGN' });

function dish(id: string, name: string, more: Record<string, unknown> = {}) {
  return {
    id,
    name,
    description: null,
    allergens: [],
    diets: [],
    libraryDishId: null,
    picked: false,
    variants: [],
    choices: [],
    offered: true,
    items: [],
    cost: null,
    ...more,
  };
}

const variant = (id: string, name: string, cost: unknown, children = false) => ({
  id,
  name,
  for: children ? 'children' : 'everyone',
  allergens: [],
  diets: [],
  picked: false,
  cost,
});

function menuOf(...courses: { id: string; name: string; dishes: unknown[] }[]): EventMenu {
  return { courses } as unknown as EventMenu;
}

const MENU = menuOf(
  { id: 'c1', name: 'Starter', dishes: [dish('d_soup', 'Pepper soup', { cost: ngn('9500.00') })] },
  {
    id: 'c2',
    name: 'Main',
    dishes: [
      dish('d_rice', 'Jollof rice', {
        variants: [
          variant('v_fish', 'Fish', ngn('18000.00')),
          variant('v_kids', 'Children’s portion', null, true),
        ],
      }),
      dish('d_asun', 'Asun'),
    ],
  },
  { id: 'c3', name: 'Drinks', dishes: [] },
);

describe('Costs (sc-164045)', () => {
  it('lists every course with dishes in menu order: a plain dish as one row, a dish with variants as one row per variant', () => {
    const courses = costCourses(MENU);

    expect(courses.map((one) => one.name)).toEqual(['Starter', 'Main']);
    expect(
      allRows(courses).map((row) => [row.dish, row.variant, row.children, row.saved?.amount]),
    ).toEqual([
      ['Pepper soup', null, false, '9500.00'],
      ['Jollof rice', 'Fish', false, '18000.00'],
      ['Jollof rice', 'Children’s portion', true, undefined],
      ['Asun', null, false, undefined],
    ]);
  });

  it('sends nothing when nothing changed, and a field typed back to what is saved is unchanged', () => {
    const rows = allRows(costCourses(MENU));

    expect(planSave(rows, {}, 'en', 'NGN')).toEqual({ kind: 'none' });
    expect(planSave(rows, { d_soup: '9,500' }, 'en', 'NGN')).toEqual({ kind: 'none' });
  });

  it('sends only the changed rows, a cleared one as no cost at all and a typed 0 as 0', () => {
    const rows = allRows(costCourses(MENU));
    const plan = planSave(
      rows,
      { d_soup: '', 'd_rice/v_kids': '0', d_asun: '4,000.50', 'd_rice/v_fish': '18000' },
      'en',
      'NGN',
    );

    expect(plan).toEqual({
      kind: 'send',
      keys: ['d_soup', 'd_rice/v_kids', 'd_asun'],
      costs: [
        { dish: 'd_soup', variant: null, cost: null },
        { dish: 'd_rice', variant: 'v_kids', cost: { amount: '0.00', currency: 'NGN' } },
        { dish: 'd_asun', variant: null, cost: { amount: '4000.50', currency: 'NGN' } },
      ],
    });
  });

  it('refuses before sending what is not a number the currency takes, or longer than 15 whole digits', () => {
    const rows = allRows(costCourses(MENU));

    expect(
      planSave(
        rows,
        { d_soup: '6 naira', 'd_rice/v_kids': '17.505', d_asun: '1234567890123456' },
        'en',
        'NGN',
      ),
    ).toEqual({ kind: 'wrong', keys: ['d_soup', 'd_rice/v_kids', 'd_asun'] });
  });

  it('reads the API’s refusals by row: a number gets the number line, a row not on the menu the other', () => {
    expect(
      refusedRows(
        ['d_soup', 'd_asun'],
        [
          { propertyPath: 'costs.1.cost', message: 'x', code: 'not_found' },
          { propertyPath: 'costs.0.cost', message: 'y', code: 'validation_failed' },
        ],
      ),
    ).toEqual({ d_soup: 'number', d_asun: 'other' });
  });

  it('drops and names what was typed for rows that left, and says nothing of untouched ones', () => {
    const before = allRows(costCourses(MENU));
    const gone = menuOf(
      { id: 'c1', name: 'Starter', dishes: [] },
      { id: 'c2', name: 'Main', dishes: [dish('d_rice', 'Jollof rice')] },
    );
    const after = allRows(costCourses(gone));
    const typed = { d_soup: '10000', 'd_rice/v_fish': '19000' };

    expect(afterChange(before, after, typed, 'en', 'NGN')).toEqual({
      typed: {},
      left: [
        { kind: 'reshaped', dish: 'Jollof rice' },
        { kind: 'removed', name: 'Pepper soup' },
      ],
    });
    expect(afterChange(before, after, {}, 'en', 'NGN')).toEqual({ typed: {}, left: [] });
  });

  it('counts typed rows that left together rather than naming each', () => {
    const before = allRows(costCourses(MENU));
    const after = allRows(costCourses(menuOf({ id: 'c3', name: 'Drinks', dishes: [] })));
    const typed = { d_soup: '10000', d_asun: '4000' };

    expect(afterChange(before, after, typed, 'en', 'NGN')).toEqual({
      typed: {},
      left: [{ kind: 'removedMany', count: 2 }],
    });
  });

  it('drops what was typed back to what is saved, so another member’s Cost fills the field', () => {
    const before = allRows(costCourses(MENU));
    const typed = { d_asun: '', d_soup: '9500', 'd_rice/v_kids': '40' };

    expect(afterChange(before, before, typed, 'en', 'NGN')).toEqual({
      typed: { 'd_rice/v_kids': '40' },
      left: [],
    });
  });
});
