import { describe, expect, it } from 'vitest';

import {
  type CourseLine,
  type Need,
  type Person,
  DW,
  counted,
  needsOf,
  suits,
  warningsOf,
} from './dietaryNeeds.ts';
import {
  COMING,
  allSuitPeople,
  noNeedsPeople,
  oneCoursePeople,
  otherPeople,
  samplePeople,
} from './dietarySample.ts';
import { dietaryCourses } from './menuCourses.ts';
import type { EvCourse, EvDish } from './menuCourses.ts';
import { draftChoice, choice, option } from './dishChoices.ts';
import { variant } from './dishVariants.ts';
import { suitableFor } from './courseDefault.ts';

function person(name: string, more: Partial<Person> = {}): Person {
  return {
    name,
    reply: 'coming',
    companion: false,
    walkIn: false,
    allergies: [],
    diets: [],
    otherAllergy: null,
    otherDiet: null,
    ...more,
  };
}

function dish(id: string, more: Partial<EvDish> = {}): EvDish {
  return {
    id,
    name: id,
    desc: '',
    contains: 'none',
    diets: [],
    libraryId: null,
    pickers: [],
    ...more,
  };
}

function course(dishes: readonly EvDish[], more: Partial<EvCourse> = {}): EvCourse {
  return { id: 'c', name: 'Main', servedAt: null, answer: 'choose', skip: false, dishes, ...more };
}

const plate = (one: EvDish) => ({ dishId: one.id, variantId: null, optionIds: [] });

const GLUTEN: Need = { kind: 'allergy', code: 'gluten' };
const VEGETARIAN: Need = { kind: 'diet', code: 'vegetarian' };

const lineFor = (people: readonly Person[], courses: readonly EvCourse[]): CourseLine | null =>
  needsOf(people, courses, 'en').rows[0]?.lines[0] ?? null;

describe('who Dietary needs counts', () => {
  it('counts coming guests and their companions, never Not sure yet, not coming, no reply or a walk-in', () => {
    const people = [
      person('A', { allergies: ['gluten'] }),
      person('B', { allergies: ['gluten'], companion: true }),
      person('C', { allergies: ['gluten'], reply: 'notSure' }),
      person('D', { allergies: ['gluten'], reply: 'notComing' }),
      person('E', { allergies: ['gluten'], reply: 'none' }),
      person('F', { allergies: ['gluten'], walkIn: true }),
    ];

    expect(counted(people).map((one) => one.name)).toEqual(['A', 'B']);
    expect(needsOf(people, [], 'en').rows[0]?.count).toBe(2);
  });

  it('counts the sample room as 48 coming', () => {
    expect(needsOf(samplePeople(), [], 'en').coming).toBe(COMING);
    expect(needsOf(otherPeople(), [], 'en').coming).toBe(COMING);
  });
});

describe('the order of needs', () => {
  it('goes biggest first, allergies before diets at equal counts, then alphabetically', () => {
    const rows = needsOf(samplePeople(), [], 'en').rows.map((row) => DW.need(row.count, row.words));

    expect(rows).toEqual([
      '6 vegetarian',
      '3 gluten (coeliac)',
      '2 milk',
      '2 peanuts',
      '2 vegan',
      '1 sesame',
      '1 kosher',
    ]);
  });

  it('puts Other last, counting the needs written', () => {
    const needs = needsOf(otherPeople(), [], 'en');

    expect(needs.other?.count).toBe(3);
    expect(DW.other(needs.other?.count ?? 0)).toBe('3 other needs');
    expect(needs.other?.people).toEqual([
      { name: 'Bola Ajayi', words: ['Cinnamon'] },
      { name: 'Ngozi Eze', words: ['Kiwi', 'No mushrooms'] },
    ]);
  });

  it('reads No dietary needs recorded with nobody counted having one', () => {
    const needs = needsOf(noNeedsPeople(), dietaryCourses(), 'en');

    expect(needs.rows).toEqual([]);
    expect(needs.other).toBeNull();
  });
});

describe('what suits', () => {
  it('never suits an allergy with Allergens not stated', () => {
    const x = dish('x', { contains: null });

    expect(suits(course([x]), plate(x), GLUTEN)).toBe(false);
  });

  it('suits a diet only when marked for it, inferring nothing from vegan', () => {
    const vegan = dish('x', { diets: ['vegan'] });
    const vegetarian = dish('x', { diets: ['vegetarian'] });

    expect(suits(course([vegan]), plate(vegan), VEGETARIAN)).toBe(false);
    expect(suits(course([vegetarian]), plate(vegetarian), VEGETARIAN)).toBe(true);
  });

  it('rules a dish out when a required choice has too few safe options', () => {
    const asks = dish('rice', {
      choices: [choice('side', 'And a side?', [option('bread', 'Bread', ['gluten'])])],
    });
    const free = dish('rice', {
      choices: [
        choice('side', 'And a side?', [option('bread', 'Bread', ['gluten'])], { required: false }),
      ],
    });

    expect(suits(course([asks]), plate(asks), GLUTEN)).toBe(false);
    expect(suits(course([free]), plate(free), GLUTEN)).toBe(true);
  });

  it('counts each Everyone variant as a dish instead of its dish, and a Children only variant for nothing', () => {
    const jollof = dish('jollof', {
      contains: ['gluten'],
      variants: [
        variant('a', 'Chicken', 'everyone', 'none', []),
        variant('b', 'Beef', 'everyone', 'none', []),
        variant('k', 'Children’s plain', 'children', 'none', []),
      ],
    });

    expect(lineFor([person('A', { allergies: ['gluten'] })], [course([jollof])])).toMatchObject({
      kind: 'suits',
      dishes: 2,
    });
  });

  it('reads a variant’s own diets, never its dish’s, as sc-1362’s default does', () => {
    const rice = dish('rice', {
      diets: ['vegetarian'],
      variants: [
        variant('a', 'Plain', 'everyone', 'none', []),
        variant('b', 'Fish', 'everyone', 'none', ['pescatarian']),
      ],
    });

    const one = course([rice]);
    const plain = { dishId: 'rice', variantId: 'a', optionIds: [] };

    expect(lineFor([person('A', { diets: ['vegetarian'] })], [one])).toMatchObject({
      kind: 'warn',
    });
    expect(suits(one, plain, VEGETARIAN)).toBe(suitableFor(one, plain).includes('vegetarian'));
  });

  it('counts a dish a draft choice hides for nothing', () => {
    const hidden = dish('hidden', { choices: [draftChoice()] });

    expect(
      lineFor([person('A', { allergies: ['gluten'] })], [course([hidden, dish('ok')])]),
    ).toMatchObject({
      kind: 'suits',
      dishes: 1,
    });
  });
});

describe('course lines and warnings', () => {
  it('warns on an allergy and on a diet, in the decided sentences', () => {
    const courses = [course([dish('bread', { contains: ['gluten'] })], { name: 'Starters' })];

    expect(lineFor([person('A', { allergies: ['gluten'] })], courses)).toMatchObject({
      kind: 'warn',
      words: 'Starters has nothing for 1 guest who can’t eat gluten.',
    });
    expect(
      lineFor([person('A', { diets: ['vegan'] }), person('B', { diets: ['vegan'] })], courses),
    ).toMatchObject({ kind: 'warn', words: 'Starters has nothing vegan for 2 guests.' });
  });

  it('still warns on a course guests may skip', () => {
    const courses = [course([dish('bread', { contains: ['gluten'] })], { skip: true })];

    expect(lineFor([person('A', { allergies: ['gluten'] })], courses)?.kind).toBe('warn');
  });

  it('gives a course with no dishes no line', () => {
    expect(lineFor([person('A', { allergies: ['gluten'] })], [course([])])).toBeNull();
  });

  it('says suits or does not suit on Everyone gets the same, and never counts it in the top line', () => {
    const soup = dish('Pepper soup', { contains: ['fish'], diets: ['pescatarian'] });
    const same = [course([soup], { answer: 'same', name: 'Starter' })];
    const needs = needsOf([person('A', { diets: ['vegetarian'] })], same, 'en');

    expect(needs.rows[0]?.lines[0]).toMatchObject({
      kind: 'same',
      words: 'Pepper soup does not suit',
      suits: false,
    });
    expect(needs.warned).toEqual([]);
  });

  it('suits Everyone gets the same when one of its Everyone variants does', () => {
    const soup = dish('Pepper soup', {
      diets: ['pescatarian'],
      variants: [variant('v', 'Vegetable', 'everyone', 'none', ['vegetarian'])],
    });

    expect(
      lineFor([person('A', { diets: ['vegetarian'] })], [course([soup], { answer: 'same' })]),
    ).toMatchObject({ kind: 'same', words: 'Pepper soup suits' });
  });
});

describe('the sample states', () => {
  it('warns on Main and Dessert, each course repeating its own warnings', () => {
    const needs = needsOf(samplePeople(), dietaryCourses(), 'en');

    expect(needs.warned).toEqual(['k2', 'k3']);
    expect(DW.top(needs.warned.length)).toBe('2 courses have nothing for someone.');
    expect(warningsOf(needs, 'k3')).toEqual([
      'Dessert has nothing for 3 guests who can’t eat gluten.',
      'Dessert has nothing for 2 guests who can’t eat milk.',
    ]);
    expect(warningsOf(needs, 'k2')).toEqual(['Main has nothing kosher for 1 guest.']);
    expect(warningsOf(needs, 'k4')).toEqual([]);
  });

  it('says the top line in the singular with one course warned', () => {
    const needs = needsOf(oneCoursePeople(), dietaryCourses(), 'en');

    expect(DW.top(needs.warned.length)).toBe('1 course has nothing for someone.');
  });

  it('has no warning when all suit', () => {
    expect(needsOf(allSuitPeople(), dietaryCourses(true), 'en').warned).toEqual([]);
  });
});
