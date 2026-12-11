import type { Allergen, Diet } from './guestKitchenWords.ts';
import type { Contains, Lang } from './menuLibrary.ts';
import type { EvCourse, EvDish } from './menuCourses.ts';
import { choicesOf, dishHidden } from './dishChoices.ts';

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
  demoOnly: 'Demo only',
  replyComes: 'A guest replies Coming, vegan',
  replyNote: 'The product updates within 10 seconds of a reply, a guest record or a menu change.',
} as const;

export const needWords = (need: Need): string =>
  need.kind === 'allergy' ? ALLERGY_WORDS[need.code] : DIET_WORDS[need.code];

/** sc-99's coming set: everyone who answered Coming, companions included; never a walk-in. */
export const counted = (people: readonly Person[]): Person[] =>
  people.filter((one) => one.reply === 'coming' && !one.walkIn);

/** What the meal step offers on a course guests choose: each finished dish, or each of its Everyone variants in its place. */
interface Offered {
  contains: Contains;
  diets: readonly Diet[];
  dish: EvDish;
}

function offeredOf(dish: EvDish): Offered[] {
  if (dishHidden(dish)) return [];
  const variants = dish.variants ?? [];
  if (variants.length === 0) return [{ contains: dish.contains, diets: dish.diets, dish }];

  return variants
    .filter((one) => one.for === 'everyone')
    .map((one) => ({
      contains: one.contains,
      diets: one.diets.length > 0 ? one.diets : dish.diets,
      dish,
    }));
}

const safeFrom = (contains: Contains, code: NamedAllergen): boolean =>
  contains != null && (contains === 'none' || !contains.includes(code));

/** The meal step's rule for a person with only this need: Allergens not stated never suits an allergy, and a required choice needs enough options left. */
export function suits(one: Offered, need: Need): boolean {
  if (need.kind === 'diet') return one.diets.includes(need.code);
  if (!safeFrom(one.contains, need.code)) return false;

  return choicesOf(one.dish).every(
    (choice) =>
      !choice.required ||
      choice.options.filter((option) => safeFrom(option.contains, need.code)).length >= choice.pick,
  );
}

function lineOf(course: EvCourse, need: Need, count: number): CourseLine | null {
  if (course.answer === 'same') {
    const dish = course.dishes.find((one) => offeredOf(one).length > 0);
    if (dish == null) return null;
    const ok = offeredOf(dish).some((one) => suits(one, need));

    return {
      kind: 'same',
      courseId: course.id,
      course: course.name,
      words: ok ? DW.sameSuits(dish.name) : DW.sameNot(dish.name),
      suits: ok,
    };
  }

  const offered = course.dishes.flatMap(offeredOf);
  if (offered.length === 0) return null;
  const dishes = offered.filter((one) => suits(one, need)).length;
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

const keyOf = (need: Need) => `${need.kind}:${need.code}`;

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
    const known = byNeed.get(keyOf(need));
    if (known == null) byNeed.set(keyOf(need), { need, names: [name] });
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

function person(
  name: string,
  allergies: readonly NamedAllergen[] = [],
  diets: readonly Diet[] = [],
  more: Partial<Person> = {},
): Person {
  return {
    name,
    reply: 'coming',
    companion: false,
    walkIn: false,
    allergies,
    diets,
    otherAllergy: null,
    otherDiet: null,
    ...more,
  };
}

const fillers = (n: number): Person[] =>
  Array.from({ length: n }, (_, index) => person(`Coming guest ${index + 1}`));

const NOT_COUNTED: readonly Person[] = [
  person('Yusuf Ibrahim', [], ['vegan'], { reply: 'notSure' }),
  person('Ama Owusu', ['gluten'], [], { reply: 'notComing' }),
  person('Ken Adams', ['milk'], [], { reply: 'none' }),
  person('Paul Smith', ['peanuts'], [], { walkIn: true }),
];

const WITH_NEEDS: readonly Person[] = [
  person('Adaeze Okafor', [], ['vegetarian']),
  person('Tunde Bakare', [], ['vegetarian']),
  person('Kemi Bakare', [], ['vegetarian'], { companion: true }),
  person('Ifeoma Nwosu', [], ['vegetarian', 'vegan']),
  person('Hannah Clarke', [], ['vegetarian']),
  person('Rahul Mehta', [], ['vegetarian']),
  person('Chiamaka Obi', ['gluten']),
  person('Oliver Grant', ['gluten']),
  person('Sade Adeyemi', ['gluten']),
  person('Femi Johnson', ['milk']),
  person('Grace Johnson', ['milk'], [], { companion: true }),
  person('Daniel Mensah', ['peanuts']),
  person('Zainab Bello', ['peanuts']),
  person('Lucy Tan', [], ['vegan']),
  person('Chidi Okonkwo-Williams', ['sesame']),
  person('Miriam Levy', [], ['kosher']),
];

export const COMING = 48;

const room = (people: readonly Person[]): Person[] => [
  ...people,
  ...fillers(COMING - people.length),
  ...NOT_COUNTED,
];

export const samplePeople = (): Person[] => room(WITH_NEEDS);

export const oneCoursePeople = (): Person[] =>
  room(WITH_NEEDS.filter((one) => one.name !== 'Miriam Levy'));

export const otherPeople = (): Person[] =>
  room([
    ...WITH_NEEDS,
    person('Ngozi Eze', [], [], { otherAllergy: 'Kiwi', otherDiet: 'No mushrooms' }),
    person('Bola Ajayi', [], [], { otherAllergy: 'Cinnamon' }),
  ]);

export const allSuitPeople = (): Person[] =>
  room([
    person('Zainab Bello', ['peanuts'], ['halal']),
    person('Yemi Lawal', [], ['halal']),
    person('Aisha Danjuma', [], ['halal']),
    person('Daniel Mensah', ['peanuts']),
    person('Chidi Okonkwo-Williams', ['sesame']),
    person('Femi Johnson', ['milk']),
  ]);

export const noNeedsPeople = (): Person[] => room([]);

export const ARRIVING: Person = person('Tolu Martins', [], ['vegan']);

export interface DietaryStart {
  people: readonly Person[];
  names: boolean;
  open: readonly string[];
  loading: boolean;
}

export const rowKey = (need: Need): string => keyOf(need);

export function dietaryStart(over: Partial<DietaryStart> = {}): DietaryStart {
  return { people: samplePeople(), names: true, open: [], loading: false, ...over };
}
