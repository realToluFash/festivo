import { describe, expect, it } from 'vitest';

import type { NeedCourse, MenuNeed } from '@soirely/api-client';

import { warnedCourses } from '../routes/app/events/dietaryNeeds.ts';
import { type Person, counted, needsOf, suits } from './dietaryNeeds.ts';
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

const GLUTEN: MenuNeed = { kind: 'allergen', code: 'gluten' };
const VEGETARIAN: MenuNeed = { kind: 'diet', code: 'vegetarian' };

const lineFor = (people: readonly Person[], courses: readonly EvCourse[]): NeedCourse | null =>
  needsOf(people, courses).rows[0]?.courses[0] ?? null;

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
    expect(needsOf(people, []).rows[0]?.count).toBe(2);
  });

  it('counts the sample room as 48 coming', () => {
    expect(needsOf(samplePeople(), []).coming).toBe(COMING);
    expect(needsOf(otherPeople(), []).coming).toBe(COMING);
  });
});

describe('the needs counted', () => {
  it('counts Other by the needs written, and names nobody without guests.manage', () => {
    const needs = needsOf(otherPeople(), []);

    expect(needs.other?.count).toBe(3);
    expect(needs.other?.people).toContainEqual({
      name: 'Ngozi Eze',
      words: ['Kiwi', 'No mushrooms'],
    });

    const unnamed = needsOf(otherPeople(), [], false);
    expect(unnamed.other).toEqual({ count: 3, people: null });
    expect(unnamed.rows.every((row) => row.names == null)).toBe(true);
  });

  it('has no row and no Other with nobody counted having one', () => {
    const needs = needsOf(noNeedsPeople(), dietaryCourses());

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
      answer: 'choose',
      suits: 2,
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

    expect(lineFor([person('A', { diets: ['vegetarian'] })], [one])).toMatchObject({ suits: 0 });
    expect(suits(one, plain, VEGETARIAN)).toBe(false);
  });

  it('counts a dish a draft choice hides for nothing', () => {
    const hidden = dish('hidden', { choices: [draftChoice()] });

    expect(
      lineFor([person('A', { allergies: ['gluten'] })], [course([hidden, dish('ok')])]),
    ).toMatchObject({
      answer: 'choose',
      suits: 1,
    });
  });
});

describe('course lines', () => {
  it('has nothing on a course guests may skip, like any other', () => {
    const courses = [course([dish('bread', { contains: ['gluten'] })], { skip: true })];

    expect(lineFor([person('A', { allergies: ['gluten'] })], courses)?.suits).toBe(0);
  });

  it('gives a course with no dishes no line', () => {
    expect(lineFor([person('A', { allergies: ['gluten'] })], [course([])])).toBeNull();
  });

  it('weighs the one dish on Everyone gets the same, and never counts it in the top line', () => {
    const soup = dish('Pepper soup', { contains: ['fish'], diets: ['pescatarian'] });
    const same = [course([soup], { answer: 'same', name: 'Starter' })];
    const needs = needsOf([person('A', { diets: ['vegetarian'] })], same);

    expect(needs.rows[0]?.courses[0]).toMatchObject({ dish: 'Pepper soup', suits: false });
    expect(warnedCourses(needs)).toBe(0);
  });

  it('suits Everyone gets the same when one of its Everyone variants does', () => {
    const soup = dish('Pepper soup', {
      diets: ['pescatarian'],
      variants: [variant('v', 'Vegetable', 'everyone', 'none', ['vegetarian'])],
    });

    expect(
      lineFor([person('A', { diets: ['vegetarian'] })], [course([soup], { answer: 'same' })]),
    ).toMatchObject({ answer: 'same', suits: true });
  });
});

describe('the sample states', () => {
  it('warns on two courses, on one, and on none', () => {
    expect(warnedCourses(needsOf(samplePeople(), dietaryCourses()))).toBe(2);
    expect(warnedCourses(needsOf(oneCoursePeople(), dietaryCourses()))).toBe(1);
    expect(warnedCourses(needsOf(allSuitPeople(), dietaryCourses(true)))).toBe(0);
  });
});
