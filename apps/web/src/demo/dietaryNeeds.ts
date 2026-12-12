import type { MenuNeeds, MenuNeedRow, NeedCourse, MenuNeed } from '@soirely/api-client';

import type { Allergen, Diet } from './guestKitchenWords.ts';
import { type Contains, DISH_ALLERGENS } from './menuLibrary.ts';
import type { EvCourse, EvDish } from './menuCourses.ts';
import {
  type CourseDefault,
  everyoneVariants,
  offeredDishes,
  suitableFor,
} from './courseDefault.ts';
import { choicesOf } from './dishChoices.ts';
import { hasVariants } from './dishVariants.ts';
import { type MealContains, type MealDish, nothingSafe } from './mealStep.ts';
import { containsOf } from './seePicks.ts';

/** sc-3916's figures for the demo's sample room, in the shape the API sends the product's Menu. */
export type NamedAllergen = Exclude<Allergen, 'other'>;

export type Reply = 'coming' | 'notSure' | 'notComing' | 'none';

export interface Person {
  name: string;
  reply: Reply;
  companion: boolean;
  walkIn: boolean;
  allergies: readonly NamedAllergen[];
  diets: readonly Diet[];
  otherAllergy: string | null;
  otherDiet: string | null;
}

export const DW = {
  demoOnly: 'Demo only',
  replyComes: 'A guest replies Coming, vegan',
  replyNote: 'The product updates within 10 seconds of a reply, a guest record or a menu change.',
} as const;

/** sc-99's coming set: everyone who answered Coming, companions included; never a walk-in. */
export const counted = (people: readonly Person[]): Person[] =>
  people.filter((one) => one.reply === 'coming' && !one.walkIn);

/** What the meal step offers, as sc-1362's default names a pick: each dish guests can see, or each of its Everyone variants in its place. */
export function offeredOf(course: EvCourse): CourseDefault[] {
  return offeredDishes(course).flatMap((dish): CourseDefault[] =>
    hasVariants(dish)
      ? everyoneVariants(dish).map((one) => ({ dishId: dish.id, variantId: one.id, optionIds: [] }))
      : [{ dishId: dish.id, variantId: null, optionIds: [] }],
  );
}

/** A plate never stated holds any of the 14, as See picks reads it (sc-3907). */
const stated = (contains: Contains): MealContains => contains ?? DISH_ALLERGENS;

/** The pick as the guest's meal step shows it, so its own rule decides. */
function mealDish(dish: EvDish, pick: CourseDefault): MealDish {
  return {
    id: dish.id,
    name: dish.name,
    desc: dish.desc,
    contains: stated(containsOf(dish, pick.variantId, [])),
    ways: [],
    choices: choicesOf(dish).map((choice) => ({
      id: choice.id,
      question: choice.question,
      pick: choice.pick,
      required: choice.required,
      options: choice.options.map((one) => ({
        id: one.id,
        name: one.name,
        contains: stated(one.contains),
      })),
    })),
  };
}

/** A diet by sc-1362's suitableFor; an allergy by the meal step's nothingSafe, for a person with only that allergy. */
export function suits(course: EvCourse, pick: CourseDefault, need: MenuNeed): boolean {
  if (need.kind === 'diet') return suitableFor(course, pick).includes(need.code);
  const dish = course.dishes.find((one) => one.id === pick.dishId);

  return dish != null && !nothingSafe(mealDish(dish, pick), [need.code]);
}

function lineOf(course: EvCourse, need: MenuNeed): NeedCourse | null {
  const offered = offeredOf(course);
  const first = offered[0];
  if (first == null) return null;
  const named = { course: course.id, name: course.name };

  if (course.answer === 'same')
    return {
      ...named,
      answer: 'same',
      dish: course.dishes.find((one) => one.id === first.dishId)?.name ?? '',
      suits: offered
        .filter((one) => one.dishId === first.dishId)
        .some((one) => suits(course, one, need)),
    };

  return {
    ...named,
    answer: 'choose',
    suits: offered.filter((one) => suits(course, one, need)).length,
  };
}

/** Without `named`, as the API answers someone who does not hold guests.manage. */
export function needsOf(
  people: readonly Person[],
  courses: readonly EvCourse[],
  named = true,
): MenuNeeds {
  const coming = counted(people);
  const byNeed = new Map<string, { need: MenuNeed; names: string[] }>();
  const add = (need: MenuNeed, name: string) => {
    const known = byNeed.get(need.code);
    if (known == null) byNeed.set(need.code, { need, names: [name] });
    else known.names.push(name);
  };
  for (const one of coming) {
    for (const code of one.allergies) add({ kind: 'allergen', code }, one.name);
    for (const code of one.diets) add({ kind: 'diet', code }, one.name);
  }

  const others = coming
    .map((one) => ({
      name: one.name,
      words: [one.otherAllergy, one.otherDiet].filter((words) => words != null),
    }))
    .filter((one) => one.words.length > 0);

  return {
    coming: coming.length,
    names: named,
    rows: [...byNeed.values()].map(({ need, names }): MenuNeedRow => ({
      need,
      count: names.length,
      names: named ? names : null,
      courses: courses.map((course) => lineOf(course, need)).filter((line) => line != null),
    })),
    other:
      others.length === 0
        ? null
        : {
            count: others.reduce((sum, one) => sum + one.words.length, 0),
            people: named ? others : null,
          },
  };
}
