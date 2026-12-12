import type { Allergen, Diet } from './guestKitchenWords.ts';
import { type Contains, type Lang, DISH_ALLERGENS } from './menuLibrary.ts';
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
import { rowKey } from './dietarySample.ts';

/** sc-3916: Dietary needs on the event's Menu, counted from the coming guests' records (sc-3777) and checked against the menu by the meal step's rule (sc-3907). */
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

export type Need = { kind: 'allergy'; code: NamedAllergen } | { kind: 'diet'; code: Diet };

export type CourseLine =
  | { kind: 'suits'; courseId: string; course: string; dishes: number }
  | { kind: 'warn'; courseId: string; course: string; words: string }
  | { kind: 'same'; courseId: string; course: string; words: string; suits: boolean };

export interface NeedRow {
  need: Need;
  count: number;
  words: string;
  names: readonly string[];
  lines: readonly CourseLine[];
}

export interface OtherRow {
  count: number;
  people: readonly { name: string; words: readonly string[] }[];
}

export interface Needs {
  coming: number;
  rows: readonly NeedRow[];
  other: OtherRow | null;
  warned: readonly string[];
}

const ALLERGY_WORDS: Record<NamedAllergen, string> = {
  gluten: 'gluten (coeliac)',
  crustaceans: 'crustaceans',
  eggs: 'eggs',
  fish: 'fish',
  peanuts: 'peanuts',
  soybeans: 'soya',
  milk: 'milk',
  tree_nuts: 'tree nuts',
  celery: 'celery',
  mustard: 'mustard',
  sesame: 'sesame',
  sulphites: 'sulphites',
  lupin: 'lupin',
  molluscs: 'molluscs',
};

const CANT_EAT: Record<NamedAllergen, string> = { ...ALLERGY_WORDS, gluten: 'gluten' };

const DIET_WORDS: Record<Diet, string> = {
  vegetarian: 'vegetarian',
  vegan: 'vegan',
  pescatarian: 'pescatarian',
  halal: 'halal',
  kosher: 'kosher',
  no_pork: 'no pork',
  no_beef: 'no beef',
  no_alcohol: 'no alcohol',
};

const DIET_DISH: Record<Diet, string> = {
  ...DIET_WORDS,
  no_pork: 'pork-free',
  no_beef: 'beef-free',
  no_alcohol: 'alcohol-free',
};

const guests = (n: number) => (n === 1 ? '1 guest' : `${n} guests`);

export const DW = {
  title: 'Dietary needs',
  sub: (coming: number) => `Coming guests · ${coming} · biggest first`,
  allergy: 'Allergy',
  diet: 'Diet',
  need: (count: number, words: string) => `${count} ${words}`,
  other: (n: number) => (n === 1 ? '1 other need' : `${n} other needs`),
  notChecked: 'Not checked against the menu.',
  suits: (n: number) => (n === 1 ? '1 dish suits' : `${n} dishes suit`),
  sameSuits: (dish: string) => `${dish} suits`,
  sameNot: (dish: string) => `${dish} does not suit`,
  allergyWarn: (course: string, n: number, allergen: string) =>
    `${course} has nothing for ${guests(n)} who can’t eat ${allergen}.`,
  dietWarn: (course: string, n: number, diet: string) =>
    `${course} has nothing ${diet} for ${guests(n)}.`,
  top: (n: number) =>
    n === 1 ? '1 course has nothing for someone.' : `${n} courses have nothing for someone.`,
  see: 'See dietary needs',
  showNames: 'Show names',
  hideNames: 'Hide names',
  namesOf: (verb: string, row: string) => `${verb}, ${row}`,
  countsOnly: 'Counts only. Names are shown to people who can manage guests.',
  none: 'No dietary needs recorded',
  loading: 'Loading dietary needs…',
  failed: 'Dietary needs did not load. The courses are not checked against them until they do.',
  stale: (at: string) => `Not up to date. These figures are from ${at}.`,
  retry: 'Try again',
  demoOnly: 'Demo only',
  replyComes: 'A guest replies Coming, vegan',
  replyNote: 'The product updates within 10 seconds of a reply, a guest record or a menu change.',
} as const;

export const needWords = (need: Need): string =>
  need.kind === 'allergy' ? ALLERGY_WORDS[need.code] : DIET_WORDS[need.code];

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
export function suits(course: EvCourse, pick: CourseDefault, need: Need): boolean {
  if (need.kind === 'diet') return suitableFor(course, pick).includes(need.code);
  const dish = course.dishes.find((one) => one.id === pick.dishId);

  return dish != null && !nothingSafe(mealDish(dish, pick), [need.code]);
}

function lineOf(course: EvCourse, need: Need, count: number): CourseLine | null {
  const offered = offeredOf(course);
  const first = offered[0];
  if (first == null) return null;

  if (course.answer === 'same') {
    const ok = offered
      .filter((one) => one.dishId === first.dishId)
      .some((one) => suits(course, one, need));
    const name = course.dishes.find((one) => one.id === first.dishId)?.name ?? '';

    return {
      kind: 'same',
      courseId: course.id,
      course: course.name,
      words: ok ? DW.sameSuits(name) : DW.sameNot(name),
      suits: ok,
    };
  }

  const dishes = offered.filter((one) => suits(course, one, need)).length;
  if (dishes > 0) return { kind: 'suits', courseId: course.id, course: course.name, dishes };

  return {
    kind: 'warn',
    courseId: course.id,
    course: course.name,
    words:
      need.kind === 'allergy'
        ? DW.allergyWarn(course.name, count, CANT_EAT[need.code])
        : DW.dietWarn(course.name, count, DIET_DISH[need.code]),
  };
}

/** Biggest first; at equal counts allergies before diets, then alphabetically in the viewer's language. */
export function ordered(rows: readonly NeedRow[], lang: Lang): NeedRow[] {
  const collator = new Intl.Collator(lang);

  return [...rows].sort(
    (a, b) =>
      b.count - a.count ||
      (a.need.kind === b.need.kind ? 0 : a.need.kind === 'allergy' ? -1 : 1) ||
      collator.compare(a.words, b.words),
  );
}

export function needsOf(
  people: readonly Person[],
  courses: readonly EvCourse[],
  lang: Lang,
): Needs {
  const coming = counted(people);
  const byNeed = new Map<string, { need: Need; names: string[] }>();
  const add = (need: Need, name: string) => {
    const known = byNeed.get(rowKey(need));
    if (known == null) byNeed.set(rowKey(need), { need, names: [name] });
    else known.names.push(name);
  };
  for (const one of coming) {
    for (const code of one.allergies) add({ kind: 'allergy', code }, one.name);
    for (const code of one.diets) add({ kind: 'diet', code }, one.name);
  }

  const collator = new Intl.Collator(lang);
  const rows = ordered(
    [...byNeed.values()].map(({ need, names }) => ({
      need,
      count: names.length,
      words: needWords(need),
      names: [...names].sort(collator.compare),
      lines: courses
        .map((course) => lineOf(course, need, names.length))
        .filter((line) => line != null),
    })),
    lang,
  );

  const others = coming
    .map((one) => ({
      name: one.name,
      words: [one.otherAllergy, one.otherDiet].filter((words) => words != null),
    }))
    .filter((one) => one.words.length > 0)
    .sort((a, b) => collator.compare(a.name, b.name));
  const otherCount = others.reduce((sum, one) => sum + one.words.length, 0);

  const warnedIds = new Set(
    rows.flatMap((row) => row.lines.filter((line) => line.kind === 'warn').map((l) => l.courseId)),
  );

  return {
    coming: coming.length,
    rows,
    other: otherCount === 0 ? null : { count: otherCount, people: others },
    warned: courses.filter((one) => warnedIds.has(one.id)).map((one) => one.id),
  };
}

export const warningsOf = (needs: Needs, courseId: string): string[] =>
  needs.rows.flatMap((row) =>
    row.lines.flatMap((line) =>
      line.kind === 'warn' && line.courseId === courseId ? [line.words] : [],
    ),
  );

export const hasNeeds = (needs: Needs): boolean => needs.rows.length > 0 || needs.other != null;
