import { type CourseDefault, DFW, pickWords, suitableFor } from './courseDefault.ts';
import { type Allergen, type Diet, GUEST_KITCHEN_NAMES } from './guestKitchenWords.ts';
import { type Choice, type ChoiceOption, hasChoices } from './dishChoices.ts';
import { type Variant, hasVariants, isForEveryone, variantsOf } from './dishVariants.ts';
import { type EvCourse, type EvDish, coursesAt, picksCourses } from './menuCourses.ts';
import { type Contains, type DishAllergen, DISH_ALLERGENS, listOf } from './menuLibrary.ts';
import { MENU_EVENT } from './menuServed.ts';
import { dayWords } from './picksClose.ts';
import type { DemoLink } from './settings.ts';
import { allClosedWorld, closedOnlyWorld, oneLeftWorld, writeWorld } from './writeToThemSample.ts';

/** sc-3909's See picks (board SeePicks, drawn into page 32's Menu): every person coming in exactly one state per course, the figures adding up to the room, and the host choosing for a guest. */
export type Access = 'manage' | 'read' | 'counts';

export interface Person {
  id: string;
  name: string;
  party: string;
  allergies: readonly Allergen[];
  diets: readonly (Diet | 'other')[];
}

export interface Party {
  id: string;
  replier: string;
}

export interface Override {
  by: string;
  at: string;
}

/** Being defaulted is never stored (sc-1362): a person with no pick is worked out as defaulted once the course's choose-by date has passed. */
export type How = 'guest' | 'host';

export interface DishPick {
  kind: 'dish';
  dishId: string;
  variantId: string | null;
  optionIds: readonly string[];
  how: How;
  override?: Override;
}

/** sc-3913's Menu changed: the course is asked again, and the pick they had is kept by name. */
export interface Changed {
  kind: 'changed';
  picked: string;
  /** An allergen added to the dish they had, so the host sees them too, though they can still pick again (sc-216604). */
  clash?: readonly DishAllergen[];
}

/** What is stored for a person on a course; nothing stored is not chosen. */
export type Pick = DishPick | { kind: 'kitchen' } | { kind: 'skipped' } | Changed;

export interface PicksWorld {
  courses: readonly EvCourse[];
  people: readonly Person[];
  parties: readonly Party[];
  picks: Readonly<Record<string, Readonly<Record<string, Pick>>>>;
  held: number;
  today: string;
  chooseBy: Readonly<Record<string, string>>;
  /** The courses whose picks have closed with no default to give (sc-3905). */
  closed?: readonly string[];
}

export type Excluded = { kind: 'allergy' } | { kind: 'diet'; diet: Diet | 'other' };

export type HostReason =
  | { kind: 'nothing' }
  | { kind: 'allergy'; dish: string; allergens: readonly DishAllergen[]; notStated: boolean };

export type Spot =
  | {
      kind: 'dish';
      dishId: string;
      variantId: string | null;
      optionIds: readonly string[];
      defaulted: boolean;
    }
  | { kind: 'kitchen' }
  | { kind: 'skipped' }
  | Changed
  | { kind: 'none'; excluded: Excluded | null }
  | { kind: 'host'; reason: HostReason };

export const HOST = 'Kemi Adebayo';
export const UPDATED_AT = '19:42';

export const SW = {
  title: 'See picks',
  crumb: 'Picks',
  header: (answered: string, room: string, percent: string) =>
    `${answered} of ${room} picks in · ${percent}% of the room`,
  live: (at: string) => `Updated at ${at} · counts change as guests send their picks`,
  refreshing: 'Refreshing…',
  stale: (at: string) => `Not updated since ${at}. Counts may be behind. Trying again.`,
  loading: 'Loading the picks…',
  held: (n: number, room: string) =>
    `${n} places not yet named · held for guests who haven’t named their companions. They can’t pick, so they are counted apart and are not in the room of ${room}.`,
  emptyTitle: 'Nobody is coming yet',
  emptyBody: 'Picks show here once guests say they are coming.',
  toGuests: 'Go to Guests',
  allIn: 'Everyone coming has a pick for every course.',
  menuChanged:
    'Menu changed: the dish these guests picked has changed or been taken off. They are asked again, and are not counted as in.',
  needsHost: 'Needs the host',
  needsHostBody: 'Nothing is decided for these people on these courses until you step in.',
  nothingFor: (course: string) => `${course}: nothing on this course can be picked for them.`,
  allergyFor: (course: string, dish: string, allergens: string) =>
    `${course}: their pick, ${dish}, contains ${allergens}, recorded after they picked it.`,
  allergyForNotStated: (course: string, dish: string, allergens: string) =>
    `${course}: their pick, ${dish}, has no allergens stated, and their allergy to ${allergens} was recorded after they picked it.`,
  hostCount: (course: string, n: number) => `${course} · ${people(n)}`,
  answered: (n: string, room: string) => `${n} of ${room} answered`,
  dish: 'Dish',
  chosen: 'Chosen',
  defaulted: 'Defaulted',
  everyoneElse: 'Everyone else',
  people: 'People',
  variant: 'Variant ·',
  side: 'Option ·',
  kitchen: 'Kitchen’s choice',
  skipped: 'Skipped',
  hostState: 'Needs the host',
  none: 'Not chosen',
  changed: 'Menu changed',
  theRoom: 'The room',
  noSkip: 'This course cannot be skipped.',
  perPick: 'Options are counted per pick, so they add up to the dish, not to the room.',
  asksNothing: (dish: string) =>
    `Guests are asked nothing on this course. Everyone coming gets ${dish}, except the people you give a children’s variant and anyone it rules out, who wait under Needs the host.`,
  chooseWho: 'Choose who gets it',
  chooseWhoAria: (variant: string, dish: string) => `Choose who gets ${variant}, ${dish}`,
  whoHasnt: 'Who hasn’t picked',
  whoHasntNone: 'Everyone coming has picked every course, or is with the host above.',
  whoHasntOn: (course: string) => `Who hasn’t picked · ${course}`,
  whoHasntNoneOn: (course: string) =>
    `Everyone coming has picked ${course}, or is with the host above.`,
  writeToThem: 'Write to them',
  replied: (name: string, n: number) => `Replied by ${name} · ${people(n)}`,
  notChosenOn: (courses: string) => `Not chosen: ${courses}`,
  changedOn: (course: string, dish: string) => `Menu changed: ${course} · picked ${dish}`,
  neverGiven: (n: number) => `[Never given the default · ${people(n)}]`,
  excludedOn: (course: string, why: string) => `${course} · ${why}`,
  allergy: 'allergy',
  otherDiet: 'Other diet',
  given: (n: number) => `[Given the default · ${people(n)}]`,
  givenOn: (course: string, pick: string) => `${course}: ${pick}`,
  defaultMark: '[(default)]',
  chooseFor: 'Choose for them',
  chooseForAria: (name: string) => `Choose for ${name}`,
  needsManage: 'Choosing for a guest needs Guests manage.',
  needsRead: 'Names need Guests read. These are counts only.',
  backToMenu: 'Back to the menu',
  choosing: (name: string) => `Choosing for ${name}`,
  courseOf: (course: string, at: number, all: number) => `${course} · ${at} of ${all}`,
  kitchenChoose: 'Let the kitchen choose',
  whichWay: (dish: string) => `How should ${dish} come?`,
  allergyMark: 'Allergy',
  ruledOut: (allergens: string, who: string) =>
    `Contains ${allergens}, which ${who} is allergic to. You can still pick it.`,
  ruledOutNotStated: 'Allergens not stated. You can still pick it.',
  ruledOutWho: (allergens: string, who: string) =>
    `Contains ${allergens}, which ${who} is allergic to.`,
  blank: (course: string, who: string) =>
    `Choose ${course.toLocaleLowerCase('en')} for ${who}, or let the kitchen choose.`,
  blankWay: (dish: string, who: string) => `Choose how ${who} has the ${dish}.`,
  blankOption: (question: string, who: string) => `Answer “${question}” for ${who}.`,
  save: 'Save',
  saveNext: 'Save and go on',
  cancel: 'Cancel',
  close: 'Close',
  overrideTitle: (who: string, allergens: string) =>
    `${who}’s record says ${allergens}. Pick it anyway?`,
  overrideBody: (dish: string, allergens: string, who: string) =>
    `${dish} contains ${allergens}. If ${who}’s record is out of date, the pick is saved with your name and the time you confirmed it.`,
  overrideBodyNotStated: (dish: string, who: string) =>
    `Nobody has stated what’s in ${dish}. If you know it is safe for ${who}, the pick is saved with your name and the time you confirmed it.`,
  chooseAnother: 'Choose another dish',
  pickAnyway: 'Pick it anyway',
  overrideWhoTitle: (names: string, variant: string) => `${names}: give ${variant} anyway?`,
  overrideWhoBody: (lines: string) =>
    `${lines} If a record is out of date, it is saved with your name and the time you confirmed it.`,
  leaveOut: 'Leave them out',
  giveAnyway: 'Give it anyway',
  refused:
    'You cannot choose for guests on this event any more: your role no longer has Guests manage. Nothing was saved.',
  savedFor: (course: string, who: string, what: string) => `${course} chosen for ${who}: ${what}.`,
  savedOverride: (who: string, dish: string, allergens: string) =>
    `Recorded as your pick for ${who}, despite the record: ${dish} contains ${allergens}.`,
  savedOverrideNotStated: (who: string, dish: string) =>
    `Recorded as your pick for ${who}, though nobody has stated what’s in ${dish}.`,
  whoTitle: (variant: string) => `Choose who gets ${variant}`,
  whoSub: (dish: string, course: string) => `${dish} · ${course}`,
  whoHelp:
    'Everyone coming, by who replied. Ticked people have it now. Guests are never offered it on their own page.',
  goesBack: (to: string) => `Goes back to ${to}.`,
  goesBackNone: 'Goes back to not chosen.',
  whoSaved: (variant: string, dish: string, n: number) => `${variant}, ${dish}: ${people(n)} now.`,
  whoOverride: (names: string) => `${names} recorded as your pick despite the record.`,
  demoOnly: 'Demo only',
  demoSends: (name: string) => `${name} sends their picks`,
  demoAllergy: (name: string, allergen: string, on: boolean) =>
    on ? `Remove ${name}’s ${allergen} allergy` : `Save ${allergen} as ${name}’s allergy`,
  demoNobody: 'Nobody left to send',
  summaryTitle: 'Picks',
  menuPicks: (count: number, n: string, share: string) =>
    `${n} ${count === 1 ? 'pick' : 'picks'} · ${share}% of the room`,
} as const;

function people(n: number): string {
  return n === 1 ? '1 person' : `${n} people`;
}

export const numberIn = (n: number, locale = 'en'): string => n.toLocaleString(locale);

/** Rounds down, so 100% shows only when everyone is in. */
export const percentOf = (n: number, room: number): number =>
  room === 0 ? 0 : Math.floor((n * 100) / room);

/** Whether guests can no longer pick on this course themselves (sc-3905). */
export function isClosed(world: PicksWorld, courseId: string): boolean {
  const chooseBy = world.chooseBy[courseId];

  return world.closed?.includes(courseId) === true || (chooseBy != null && world.today > chooseBy);
}

export const shownCourses = (world: PicksWorld): readonly EvCourse[] =>
  world.courses.filter((course) => course.dishes.length > 0);

/** sc-3907's course that asks guests nothing: one dish, set, with no choice and at most one variant for Everyone. */
export function asksNothing(course: EvCourse): boolean {
  if (course.answer !== 'same' || course.dishes.length !== 1) return false;
  const dish = course.dishes[0] as EvDish;

  return !hasChoices(dish) && variantsOf(dish).filter(isForEveryone).length <= 1;
}

export const everyoneVariant = (dish: EvDish): Variant | null =>
  variantsOf(dish).find(isForEveryone) ?? null;

export const codesOf = (contains: Contains): readonly DishAllergen[] =>
  contains == null || contains === 'none' ? [] : contains;
const codes = codesOf;

function optionsOf(dish: EvDish): readonly ChoiceOption[] {
  return (dish.choices ?? []).flatMap((choice: Choice) => choice.options);
}

/** What the plate holds, or null when any part of it never stated its allergens, as the product's `against` reads a plate. */
export function containsOf(
  dish: EvDish,
  variantId: string | null,
  optionIds: readonly string[],
): DishAllergen[] | null {
  const variant = variantsOf(dish).find((one) => one.id === variantId);
  const own = hasVariants(dish) ? (variant == null ? [] : variant.contains) : dish.contains;
  const options = optionsOf(dish)
    .filter((one) => optionIds.includes(one.id))
    .map((one) => one.contains);
  if (own == null || options.includes(null)) return null;
  const all = [own, ...options].flatMap((one) => codes(one));

  return DISH_ALLERGENS.filter((code) => all.includes(code));
}

/** A plate never stated holds any of the 14 (sc-3907); an Other allergy is never matched. */
export function ruledOut(person: Person, contains: readonly DishAllergen[] | null): DishAllergen[] {
  return DISH_ALLERGENS.filter(
    (code) =>
      person.allergies.includes(code as Allergen) && (contains == null || contains.includes(code)),
  );
}

/** The line under a ruled-out dish in Choose for them: what it contains, or that nobody stated it. */
export function ruledWords(
  allergens: readonly DishAllergen[],
  notStated: boolean,
  who: string,
  list: (codes: readonly DishAllergen[]) => string,
): string | null {
  if (allergens.length === 0) return null;

  return notStated ? SW.ruledOutNotStated : SW.ruledOut(list(allergens), who);
}

/** A dish's own line, or, with variants, the allergens every variant guests may pick shares; never stated when any of them was not. */
export function dishRuled(
  dish: EvDish,
  person: Person,
  list: (codes: readonly DishAllergen[]) => string,
): string | null {
  if (!hasVariants(dish)) {
    const contains = containsOf(dish, null, []);
    return ruledWords(ruledOut(person, contains), contains == null, person.name, list);
  }
  const each = variantsOf(dish)
    .filter(isForEveryone)
    .map((variant) => containsOf(dish, variant.id, []));
  const ruled = each.map((one) => ruledOut(person, one));
  if (!ruled.every((one) => one.length > 0)) return null;

  return ruledWords([...new Set(ruled.flat())], each.includes(null), person.name, list);
}

/** Nothing a guest may pick themselves is safe for this person: every dish, or every Everyone variant of it, contains one of their allergies. */
export function nothingFor(course: EvCourse, person: Person): boolean {
  return course.dishes.every((dish) =>
    hasVariants(dish)
      ? variantsOf(dish)
          .filter(isForEveryone)
          .every((variant) => ruledOut(person, containsOf(dish, variant.id, [])).length > 0)
      : ruledOut(person, containsOf(dish, null, [])).length > 0,
  );
}

export const pickOf = (world: PicksWorld, courseId: string, personId: string): Pick | undefined =>
  world.picks[courseId]?.[personId];

export function defaultOf(
  world: PicksWorld,
  course: EvCourse,
): { pick: CourseDefault; chooseBy: string; passed: boolean } | null {
  const chooseBy = world.chooseBy[course.id];
  if (course.pick == null || chooseBy == null) return null;

  return { pick: course.pick, chooseBy, passed: world.today > chooseBy };
}

/** Never given the default: any recorded allergy, then the first diet the default doesn't meet; a recorded Other diet is never met. */
export function excludedFrom(
  pick: CourseDefault,
  course: EvCourse,
  person: Person,
): Excluded | null {
  if (person.allergies.length > 0) return { kind: 'allergy' };
  const suitable = suitableFor(course, pick);
  const diet = person.diets.find((one) => one === 'other' || !suitable.includes(one));

  return diet == null ? null : { kind: 'diet', diet };
}

export function excludedWords(excluded: Excluded): string {
  if (excluded.kind === 'allergy') return SW.allergy;

  return excluded.diet === 'other' ? SW.otherDiet : GUEST_KITCHEN_NAMES.en.diets[excluded.diet];
}

function noPick(world: PicksWorld, course: EvCourse, person: Person): Spot {
  if (nothingFor(course, person)) return { kind: 'host', reason: { kind: 'nothing' } };
  const given = defaultOf(world, course);
  if (given == null) return { kind: 'none', excluded: null };
  const excluded = excludedFrom(given.pick, course, person);
  if (excluded != null || !given.passed) return { kind: 'none', excluded };

  return { kind: 'dish', ...given.pick, defaulted: true };
}

export function spotOf(world: PicksWorld, course: EvCourse, person: Person): Spot {
  const pick = pickOf(world, course.id, person.id);

  if (asksNothing(course) && pick == null) {
    const dish = course.dishes[0] as EvDish;
    const variantId = everyoneVariant(dish)?.id ?? null;

    return ruledOut(person, containsOf(dish, variantId, [])).length > 0
      ? { kind: 'host', reason: { kind: 'nothing' } }
      : { kind: 'dish', dishId: dish.id, variantId, optionIds: [], defaulted: false };
  }

  if (pick == null) return noPick(world, course, person);
  if (pick.kind !== 'dish') return pick;

  const dish = course.dishes.find((one) => one.id === pick.dishId);
  if (dish == null) return noPick(world, course, person);

  const contains = containsOf(dish, pick.variantId, pick.optionIds);
  const allergens = ruledOut(person, contains);
  if (allergens.length > 0 && pick.override == null)
    return {
      kind: 'host',
      reason: {
        kind: 'allergy',
        dish: pickName(dish, pick),
        allergens,
        notStated: contains == null,
      },
    };

  return {
    kind: 'dish',
    dishId: pick.dishId,
    variantId: pick.variantId,
    optionIds: pick.optionIds,
    defaulted: false,
  };
}

export function pickName(dish: EvDish, pick: Pick | Spot): string {
  if (pick.kind !== 'dish') return dish.name;
  const variant = variantsOf(dish).find((one) => one.id === pick.variantId);
  const options = optionsOf(dish)
    .filter((one) => pick.optionIds.includes(one.id))
    .map((one) => one.name);

  return [dish.name, variant?.name, ...options].filter(Boolean).join(', ');
}

export interface Row {
  id: string;
  kind: 'dish' | 'variant' | 'option';
  name: string;
  chosen: number;
  defaulted: number;
  dishId: string;
  variant: Variant | null;
}

export interface CourseFigures {
  course: EvCourse;
  asksNothing: boolean;
  defaultLine: string | null;
  rows: Row[];
  kitchen: number;
  skipped: number;
  host: number;
  none: number;
  changed: number;
  room: number;
  answered: number;
}

export function courseFigures(world: PicksWorld, course: EvCourse): CourseFigures {
  const spots = world.people.map((person) => spotOf(world, course, person));
  const count = (test: (spot: Spot) => boolean) => spots.filter(test).length;
  const onDish = (
    dishId: string,
    defaulted: boolean,
    test: (spot: Spot & { kind: 'dish' }) => boolean,
  ) =>
    count(
      (spot) =>
        spot.kind === 'dish' &&
        spot.dishId === dishId &&
        spot.defaulted === defaulted &&
        test(spot),
    );

  const rows = course.dishes.flatMap((dish): Row[] => [
    {
      id: dish.id,
      kind: 'dish',
      name: dish.name,
      chosen: onDish(dish.id, false, () => true),
      defaulted: onDish(dish.id, true, () => true),
      dishId: dish.id,
      variant: null,
    },
    ...variantsOf(dish).map((variant) => ({
      id: variant.id,
      kind: 'variant' as const,
      name: variant.name,
      chosen: onDish(dish.id, false, (spot) => spot.variantId === variant.id),
      defaulted: onDish(dish.id, true, (spot) => spot.variantId === variant.id),
      dishId: dish.id,
      variant,
    })),
    ...optionsOf(dish).map((option) => ({
      id: option.id,
      kind: 'option' as const,
      name: option.name,
      chosen: onDish(dish.id, false, (spot) => spot.optionIds.includes(option.id)),
      defaulted: onDish(dish.id, true, (spot) => spot.optionIds.includes(option.id)),
      dishId: dish.id,
      variant: null,
    })),
  ]);
  const host = count((spot) => spot.kind === 'host');
  const none = count((spot) => spot.kind === 'none');

  const given = defaultOf(world, course);

  return {
    course,
    asksNothing: asksNothing(course),
    defaultLine:
      given == null
        ? null
        : given.passed
          ? DFW.lineGiven(
              pickWords(course, given.pick),
              dayWords(given.chooseBy, 'en'),
              count((spot) => spot.kind === 'dish' && spot.defaulted),
            )
          : DFW.line(pickWords(course, given.pick), dayWords(given.chooseBy, 'en')),
    rows,
    kitchen: count((spot) => spot.kind === 'kitchen'),
    skipped: count((spot) => spot.kind === 'skipped'),
    host,
    none,
    changed: count((spot) => spot.kind === 'changed'),
    room: world.people.length,
    answered: world.people.length - host - none - count((spot) => spot.kind === 'changed'),
  };
}

/** Dish rows and the states, which always come to the room. Variant and option rows sit inside their dish. */
export function sumOf(figures: CourseFigures): number {
  return (
    figures.rows
      .filter((row) => row.kind === 'dish')
      .reduce((sum, row) => sum + row.chosen + row.defaulted, 0) +
    figures.kitchen +
    figures.skipped +
    figures.host +
    figures.none +
    figures.changed
  );
}

const isIn = (spot: Spot): boolean =>
  spot.kind === 'dish' || spot.kind === 'kitchen' || spot.kind === 'skipped';

/** Picks in counts the people who have answered every course guests choose; a course that asks nothing is not one. */
export function header(world: PicksWorld): { answered: number; room: number; percent: number } {
  const asked = shownCourses(world).filter((course) => !asksNothing(course));
  const answered = world.people.filter((person) =>
    asked.every((course) => isIn(spotOf(world, course, person))),
  ).length;

  return { answered, room: world.people.length, percent: percentOf(answered, world.people.length) };
}

export interface HostLine {
  person: Person;
  course: EvCourse;
  reason: HostReason;
}

export function needsHost(world: PicksWorld): HostLine[] {
  return world.people.flatMap((person) =>
    shownCourses(world).flatMap((course) => {
      const spot = spotOf(world, course, person);

      if (spot.kind === 'host') return [{ person, course, reason: spot.reason }];

      return spot.kind === 'changed' && spot.clash != null
        ? [
            {
              person,
              course,
              reason: {
                kind: 'allergy',
                dish: spot.picked,
                allergens: spot.clash,
                notStated: false,
              },
            },
          ]
        : [];
    }),
  );
}

export interface OpenCourse {
  course: EvCourse;
  excluded: Excluded | null;
}

export interface ChangedCourse {
  course: EvCourse;
  picked: string;
}

export interface WaitingPerson {
  person: Person;
  /** Every course Choose for them opens on: not chosen, then Menu changed, in menu order. */
  courses: readonly EvCourse[];
  open: readonly OpenCourse[];
  changed: readonly ChangedCourse[];
}

export interface Waiting {
  party: Party;
  people: WaitingPerson[];
}

function waitingOf(world: PicksWorld, person: Person): WaitingPerson {
  const spots = shownCourses(world).map((course) => ({
    course,
    spot: spotOf(world, course, person),
  }));
  const open = spots.flatMap(({ course, spot }): OpenCourse[] =>
    spot.kind === 'none' ? [{ course, excluded: spot.excluded }] : [],
  );
  const changed = spots.flatMap(({ course, spot }): ChangedCourse[] =>
    spot.kind === 'changed' ? [{ course, picked: spot.picked }] : [],
  );
  const courses = spots
    .filter(({ spot }) => spot.kind === 'none' || spot.kind === 'changed')
    .map(({ course }) => course);

  return { person, courses, open, changed };
}

const isExcluded = (one: WaitingPerson): boolean =>
  one.open.some((course) => course.excluded != null);

/** On one course's own list, only the people missing that course. */
const missing = (one: WaitingPerson, courseId: string | null): boolean =>
  courseId == null || one.courses.some((course) => course.id === courseId);

export function neverGiven(world: PicksWorld, courseId: string | null = null): WaitingPerson[] {
  return world.people
    .map((person) => waitingOf(world, person))
    .filter((one) => isExcluded(one) && missing(one, courseId));
}

/** Who hasn't picked, by who replied; a person never given a default is in `neverGiven` instead. */
export function whoHasnt(world: PicksWorld, courseId: string | null = null): Waiting[] {
  return world.parties.flatMap((party) => {
    const open = world.people
      .filter((person) => person.party === party.id)
      .map((person) => waitingOf(world, person))
      .filter((one) => one.courses.length > 0 && !isExcluded(one) && missing(one, courseId));

    return open.length === 0 ? [] : [{ party, people: open }];
  });
}

export function openWords(open: readonly OpenCourse[]): string {
  return SW.notChosenOn(
    listOf(
      open.map(({ course, excluded }) =>
        excluded == null ? course.name : SW.excludedOn(course.name, excludedWords(excluded)),
      ),
    ),
  );
}

export interface GivenPerson {
  person: Person;
  courses: readonly { course: EvCourse; pick: string }[];
}

export function givenDefault(world: PicksWorld): { party: Party; people: GivenPerson[] }[] {
  return world.parties.flatMap((party) => {
    const given = world.people
      .filter((person) => person.party === party.id)
      .map((person) => ({
        person,
        courses: defaultedOn(world, person).map((course) => ({
          course,
          pick: pickWords(course, course.pick as CourseDefault),
        })),
      }))
      .filter((one) => one.courses.length > 0);

    return given.length === 0 ? [] : [{ party, people: given }];
  });
}

export function defaultedOn(world: PicksWorld, person: Person, courseId?: string): EvCourse[] {
  return shownCourses(world).filter((course) => {
    const spot = spotOf(world, course, person);

    return (courseId == null || course.id === courseId) && spot.kind === 'dish' && spot.defaulted;
  });
}

export function openFor(world: PicksWorld, person: Person, courseId?: string): EvCourse[] {
  return shownCourses(world).filter((course) => {
    const kind = spotOf(world, course, person).kind;

    return courseId == null
      ? kind === 'none' || kind === 'changed'
      : course.id === courseId && (kind === 'none' || kind === 'host' || kind === 'changed');
  });
}

export function partyOf(world: PicksWorld, person: Person): Party | undefined {
  return world.parties.find((one) => one.id === person.party);
}

function withPick(world: PicksWorld, courseId: string, personId: string, pick: Pick | null) {
  const course = { ...world.picks[courseId] };
  if (pick == null) delete course[personId];
  else course[personId] = pick;

  return { ...world, picks: { ...world.picks, [courseId]: course } };
}

export function chooseFor(
  world: PicksWorld,
  courseId: string,
  personId: string,
  pick: Pick,
): PicksWorld {
  return withPick(world, courseId, personId, pick);
}

export function hasVariant(
  world: PicksWorld,
  course: EvCourse,
  person: Person,
  variantId: string,
): boolean {
  const spot = spotOf(world, course, person);
  const pick = pickOf(world, course.id, person.id);

  return (
    pick?.kind === 'dish' &&
    pick.variantId === variantId &&
    (spot.kind === 'dish' || spot.kind === 'host')
  );
}

/** Where a person unticked from a Children only variant goes: the Everyone variant on a course that asks nothing, or Needs the host if it rules them out; not chosen on any other. */
export function goesBackTo(course: EvCourse, person: Person): string | null {
  if (!asksNothing(course)) return null;
  const dish = course.dishes[0] as EvDish;
  const everyone = everyoneVariant(dish);
  if (ruledOut(person, containsOf(dish, everyone?.id ?? null, [])).length > 0) return SW.needsHost;

  return everyone?.name ?? dish.name;
}

export function giveVariant(
  world: PicksWorld,
  course: EvCourse,
  dishId: string,
  variantId: string,
  ticked: ReadonlySet<string>,
  confirmed: Override | null,
): PicksWorld {
  const dish = course.dishes.find((one) => one.id === dishId);
  const contains = dish == null ? [] : containsOf(dish, variantId, []);

  return world.people.reduce((next, person) => {
    const had = hasVariant(world, course, person, variantId);
    const overridden = confirmed != null && ruledOut(person, contains).length > 0;
    if (ticked.has(person.id) && !had)
      return withPick(next, course.id, person.id, {
        kind: 'dish',
        dishId,
        variantId,
        optionIds: [],
        how: 'host',
        ...(overridden ? { override: confirmed } : {}),
      });
    if (!ticked.has(person.id) && had) return withPick(next, course.id, person.id, null);

    return next;
  }, world);
}

export function menuFigures(world: PicksWorld): Map<string, { count: number; share: number }> {
  const out = new Map<string, { count: number; share: number }>();
  for (const course of shownCourses(world))
    for (const row of courseFigures(world, course).rows) {
      if (row.kind === 'option') continue;
      const count = row.chosen + row.defaulted;
      out.set(row.id, { count, share: percentOf(count, world.people.length) });
    }

  return out;
}

type Code = string;
type Row48 = readonly [
  name: string,
  allergies: readonly Allergen[],
  main: Code,
  dessert: Code,
  starter?: 'kids',
];

const PARTIES: readonly (readonly Row48[])[] = [
  [
    ['Bea Mensah', [], '-', '-'],
    ['Kofi Mensah', [], '-', '-'],
    ['Ama Mensah', [], 'jc', '-'],
  ],
  [
    ['Kwame Asante', ['celery', 'peanuts'], '-', 'cc'],
    ['Efua Asante', [], 'jc', 'cc'],
    ['Kojo Asante', ['celery'], '-', 'z'],
  ],
  [
    ['Ada Obi', ['milk'], 'jc', 'cc'],
    ['Chidi Obi', [], 'jc', 'cc'],
    ['Ngozi Obi', [], 'sb', 'z'],
  ],
  [
    ['Segun Bello', [], 'sb', 'cc'],
    ['Funmi Bello', [], 'jc', 'x'],
    ['Tobi Bello', [], 'jk', 'cc', 'kids'],
  ],
  [
    ['Rosa Lima', [], 'cfp', 'z'],
    ['Pedro Lima', [], 'sb', 'cc'],
    ['Inês Lima', [], 'ccp', 'z'],
  ],
  [
    ['Hana Sato', [], 'cfs', 'z'],
    ['Ken Sato', [], 'sb', 'x'],
    ['Yui Sato', [], 'ccm', 'cc'],
  ],
  [
    ['Leila Haddad', ['sesame'], 'jc', 'z'],
    ['Omar Haddad', [], 'sc', 'cc'],
    ['Nour Haddad', [], 'ccp', 'z'],
  ],
  [
    ['Mateo Ruiz', [], 'sb', 'cc'],
    ['Lucía Ruiz', [], 'jc', 'cc'],
    ['Pablo Ruiz', [], 'sc', 'x'],
  ],
  [
    ['Claire Martin', [], 'cfp', 'z'],
    ['Louis Martin', [], 'jc', 'cc'],
    ['Jeanne Martin', [], 'ccm', 'z'],
  ],
  [
    ['Femi Adeyemi', [], 'sb', 'cc'],
    ['Bisi Adeyemi', [], 'jc', 'x'],
    ['Ife Adeyemi', [], 'jk', 'cc', 'kids'],
  ],
  [
    ['Sanjay Rao', ['gluten'], 'cfp', 'z'],
    ['Priya Rao', [], 'ccp', 'z'],
    ['Arjun Rao', [], 'sc', 'cc'],
  ],
  [
    ['Zara Khan', [], 'jc', 'cc'],
    ['Imran Khan', [], 'sb', 'x'],
    ['Aisha Khan', [], 'ccm', 'z'],
  ],
  [
    ['Uche Eze', [], 'jc', 'cc'],
    ['Chioma Eze', [], 'cfs', 'z'],
    ['Obinna Eze', [], 'jc', 'x'],
  ],
  [
    ['Elena Rossi', ['fish'], 'cfs', 'cc'],
    ['Marco Rossi', [], 'jc', 'cc'],
    ['Giulia Rossi', [], 'ccm', 'z'],
  ],
  [
    ['Yusuf Ali', [], 'jc', 'cc'],
    ['Mariam Ali', [], 'k', 'k'],
    ['Hamza Ali', [], 'k', 'k'],
  ],
  [
    ['Nadia Petrova', [], '-', '-'],
    ['Ivan Petrov', [], '-', 'cc'],
    ['Sasha Petrova', [], 'jp', 'z', 'kids'],
  ],
];

const dishPick = (
  dishId: string,
  variantId: string | null,
  optionIds: readonly string[] = [],
  how: How = 'guest',
): DishPick => ({ kind: 'dish', dishId, variantId, optionIds, how });

/** sc-1362's recorded diets, which only a default reads: Bea is Vegetarian and Nadia has an Other diet. */
const DIETS_OF: Readonly<Record<string, readonly (Diet | 'other')[]>> = {
  'bea-mensah': ['vegetarian'],
  'nadia-petrova': ['other'],
};

const MAIN: Record<Code, Pick | null> = {
  '-': null,
  jc: dishPick('k2-jollof', 'v-chicken'),
  jk: dishPick('k2-jollof', 'v-kids', [], 'host'),
  jp: dishPick('k2-jollof', 'v-plain', [], 'host'),
  cfp: dishPick('k2-coconut', 'v-fish', ['c-side-plantain']),
  cfs: dishPick('k2-coconut', 'v-fish', ['c-side-salad']),
  ccp: dishPick('k2-coconut', 'v-chicken2', ['c-side-plantain']),
  ccm: dishPick('k2-coconut', 'v-chicken2', ['c-side-moimoi']),
  sb: dishPick('ev-wrap', 'v-beef'),
  sc: dishPick('ev-wrap', 'v-chicken3'),
  k: { kind: 'kitchen' },
};

const DESSERT: Record<Code, Pick | null> = {
  '-': null,
  cc: dishPick('k3-chinchin', null),
  z: dishPick('k3-zobo', null),
  x: { kind: 'skipped' },
  k: { kind: 'kitchen' },
};

const slug = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[^A-Za-z ]/g, '')
    .toLowerCase()
    .replace(/ /g, '-');

export function samplePicks(): PicksWorld {
  const parties: Party[] = [];
  const people: Person[] = [];
  const picks: Record<string, Record<string, Pick>> = { k1: {}, k2: {}, k3: {} };

  for (const party of PARTIES) {
    const id = `p-${slug((party[0] as Row48)[0])}`;
    parties.push({ id, replier: (party[0] as Row48)[0] });
    for (const [name, allergies, main, dessert, starter] of party) {
      const personId = slug(name);
      people.push({ id: personId, name, party: id, allergies, diets: DIETS_OF[personId] ?? [] });
      const mainPick = MAIN[main] ?? null;
      const dessertPick = DESSERT[dessert] ?? null;
      if (mainPick != null) (picks.k2 as Record<string, Pick>)[personId] = mainPick;
      if (dessertPick != null) (picks.k3 as Record<string, Pick>)[personId] = dessertPick;
      if (starter === 'kids')
        (picks.k1 as Record<string, Pick>)[personId] = dishPick('k1-pepper', 'v-small', [], 'host');
    }
  }

  return {
    courses: picksCourses(),
    people,
    parties,
    picks,
    held: 0,
    today: BEFORE_DATE,
    chooseBy: {},
  };
}

const CHOOSE_BY = '2026-10-16';
const BEFORE_DATE = '2026-10-14';
const AFTER_DATE = '2026-10-17';

const MAIN_DEFAULT: CourseDefault = { dishId: 'k2-jollof', variantId: 'v-chicken', optionIds: [] };
const DESSERT_DEFAULT: CourseDefault = { dishId: 'k3-zobo', variantId: null, optionIds: [] };

/** sc-1362's sample: Main's default is Jollof rice, Chicken, chosen by Friday, Oct 16; with `dessert`, Zobo sorbet on Dessert by the same date. */
function withDefaults(world: PicksWorld, today: string, dessert = false): PicksWorld {
  const set = { k2: MAIN_DEFAULT, ...(dessert ? { k3: DESSERT_DEFAULT } : {}) };

  return {
    ...world,
    today,
    courses: world.courses.map((course) => {
      const pick = (set as Record<string, CourseDefault>)[course.id];
      return pick == null ? course : { ...course, pick };
    }),
    chooseBy: Object.fromEntries(Object.keys(set).map((id) => [id, CHOOSE_BY])),
  };
}

/** After every course's choose-by date (sc-1362): Main and Dessert defaulted, and the people never given a default left not chosen. sc-3911's sheet after the close. */
export const picksAfterClose = (): PicksWorld => withDefaults(samplePicks(), AFTER_DATE, true);

function allInPicks(): PicksWorld {
  const world = picksAfterClose();
  const at = '18 Oct, 17:05';
  let next = world;
  for (const person of world.people)
    for (const course of shownCourses(world)) {
      const spot = spotOf(world, course, person);
      if (spot.kind === 'none')
        next = chooseFor(
          next,
          course.id,
          person.id,
          person.allergies.includes('celery') && course.id === 'k2'
            ? dishPick('ev-wrap', 'v-beef', [], 'host')
            : { kind: 'kitchen' },
        );
    }
  next = chooseFor(next, 'k2', 'kwame-asante', dishPick('k2-jollof', 'v-plain', [], 'host'));
  next = chooseFor(
    next,
    'k2',
    'elena-rossi',
    dishPick('k2-coconut', 'v-chicken2', ['c-side-plantain'], 'host'),
  );
  for (const id of ['kwame-asante', 'kojo-asante', 'elena-rossi'])
    next = chooseFor(next, 'k1', id, { kind: 'kitchen' });
  next = chooseFor(next, 'k3', 'ada-obi', {
    ...dishPick('k3-zobo', null, [], 'host'),
    override: { by: HOST, at },
  });

  return next;
}

function changedPicks(): PicksWorld {
  const world = samplePicks();

  return ['lucia-ruiz', 'louis-martin', 'femi-adeyemi'].reduce(
    (next, id) => chooseFor(next, 'k3', id, { kind: 'changed', picked: 'Puff puff' }),
    world,
  );
}

export const PUFF_PUFF: EvDish = {
  id: 'k3-puff',
  name: 'Puff-puff',
  desc: 'Fried dough, dusted with sugar.',
  contains: null,
  diets: [],
  libraryId: null,
  pickers: [],
};

/** sc-87421: Dessert with Puff-puff, whose allergens were never stated. Kwame has not picked Dessert; with `kojo`, Kojo picked Puff-puff before his celery was recorded. */
function notStatedPicks(kojo = false): PicksWorld {
  const world = samplePicks();
  const { 'kwame-asante': _kwame, ...dessert } = world.picks.k3 ?? {};

  return {
    ...world,
    courses: world.courses.map((course) =>
      course.id === 'k3' ? { ...course, dishes: [...course.dishes, PUFF_PUFF] } : course,
    ),
    picks: {
      ...world.picks,
      k3: kojo ? { ...dessert, 'kojo-asante': dishPick('k3-puff', null) } : dessert,
    },
  };
}

const KWAME_PUFF: Opened = {
  kind: 'chooseFor',
  personId: 'kwame-asante',
  courseId: 'k3',
  dishId: 'k3-puff',
};

export type System = 'loading' | 'refreshing' | 'stale';

export type Opened =
  | {
      kind: 'chooseFor';
      personId: string;
      courseId?: string;
      dishId?: string;
      variantId?: string;
      optionIds?: readonly string[];
      press?: boolean;
      confirm?: boolean;
      refuses?: boolean;
      /** Opened from Given the default (sc-1362): the courses the person was defaulted on, each starting at its default. */
      given?: boolean;
    }
  | {
      kind: 'chooseWho';
      courseId: string;
      dishId: string;
      variantId: string;
      toggle?: readonly string[];
      press?: boolean;
      confirm?: boolean;
      refuses?: boolean;
    };

export interface PicksStart {
  name: string;
  note: string;
  world: PicksWorld;
  access: Access;
  system: System | null;
  opened: Opened | null;
  demo: boolean;
  /** sc-216604: messages.manage, on an event that can send. */
  writes: boolean;
  /** The last party that could answer does so before Write to them is pressed, or while New message is open. */
  finishes: 'before' | 'while' | null;
  /** Opens on New message, Write to them already pressed. */
  composing: boolean;
}

function start(o: Partial<PicksStart> & { name: string; note: string }): PicksStart {
  return {
    world: samplePicks(),
    access: 'manage',
    system: null,
    opened: null,
    demo: false,
    writes: o.access == null || o.access === 'manage',
    finishes: null,
    composing: false,
    ...o,
  };
}

const KOJO_KIDS: Opened = {
  kind: 'chooseWho',
  courseId: 'k2',
  dishId: 'k2-jollof',
  variantId: 'v-kids',
};

const STATES = {
  picks: () =>
    start({
      name: 'See picks, populated, with Guests manage',
      note: 'The room of 48: the starter asks guests nothing, and Kwame, Kojo and Elena, whose allergies rule it out, wait under Needs the host; Main and Dessert are chosen. Needs the host first, then each course, then Who hasn’t picked.',
      demo: true,
    }),
  writeAll: () =>
    start({
      name: 'Write to them, all courses',
      note: 'Starter closed, Main and Dessert open. Write to them chooses Bisi, Lucía and Kwame, one lead for each party that can still pick. Camille’s party is missing only the closed Starter, so it is left out. Kwame is asked again after milk was added to the Chin chin he picked, and is under Needs the host too.',
      world: writeWorld(),
      demo: true,
    }),
  writeOpened: () =>
    start({
      name: 'New message, opened by Write to them',
      note: 'Choose guests · 3, Subject and Message blank, focus in Subject, and ‹ See picks above To.',
      world: writeWorld(),
      demo: true,
      composing: true,
    }),
  writeNobody: () =>
    start({
      name: 'Nobody who can still pick: no Write to them',
      note: 'Hugo is missing only the closed Starter. Choose for them stays.',
      world: closedOnlyWorld(),
    }),
  writeAllClosed: () =>
    start({
      name: 'Every course closed: no Write to them',
      note: 'The list the all-closed Menu’s Who hasn’t picked opens. The names stay, and Choose for them stays.',
      world: allClosedWorld(),
    }),
  writeCannot: () =>
    start({
      name: 'Without messages.manage, or on an event that can’t send: no Write to them',
      note: 'The two look the same. Choose for them stays, on its own permission.',
      world: writeWorld(),
      writes: false,
    }),
  writeLastBefore: () =>
    start({
      name: 'The last party answers just before Write to them is pressed',
      note: 'No composer opens: the list comes back without the button, focus on its heading.',
      world: oneLeftWorld(),
      finishes: 'before',
    }),
  writeLastWhile: () =>
    start({
      name: 'The last party answers while New message is open',
      note: '‹ See picks comes back to the list without the button, focus on its heading.',
      world: oneLeftWorld(),
      finishes: 'while',
    }),
  picksReadOnly: () =>
    start({
      name: 'Guests read only',
      note: 'Names, and no Choose for them or Choose who gets it.',
      access: 'read',
    }),
  picksCountsOnly: () =>
    start({
      name: 'Counts only, without Guests read',
      note: 'Needs the host as counts per course, and no Who hasn’t picked.',
      access: 'counts',
    }),
  picksLoading: () => start({ name: 'Loading', note: 'The skeleton.', system: 'loading' }),
  picksRefreshing: () =>
    start({ name: 'Refreshing', note: 'Refreshing… in the header.', system: 'refreshing' }),
  picksStale: () =>
    start({ name: 'Stale', note: 'The last figures stay on screen.', system: 'stale' }),
  picksEmpty: () =>
    start({
      name: 'Empty: nobody coming yet',
      note: 'A next step to Guests.',
      world: { ...samplePicks(), people: [], parties: [], picks: {} },
    }),
  picksAllIn: () =>
    start({
      name: 'All in, after the close',
      note: 'Main and Dessert have defaults whose date has passed (sc-1362), so everyone without an answer was defaulted. The host settled those never given the default, Kwame, Elena and Ada, and let the kitchen choose the starter for Kwame, Kojo and Elena.',
      world: allInPicks(),
    }),
  picksHeld: () =>
    start({
      name: 'Held places',
      note: '6 places not yet named, counted apart from the room.',
      world: { ...samplePicks(), held: 6 },
    }),
  picksMenuChanged: () =>
    start({
      name: 'Menu changed (sc-3913)',
      note: 'Three Dessert picks of Puff puff, which came off: counted as Menu changed and not in, and listed in Who hasn’t picked under their party with the pick they kept. Choose for them opens on Dessert.',
      world: changedPicks(),
    }),
  chooseFor: () =>
    start({
      name: 'Choose for them, open',
      note: 'Bea Mensah, Main course first, then Dessert.',
      opened: { kind: 'chooseFor', personId: 'bea-mensah' },
    }),
  chooseForBlank: () =>
    start({
      name: 'Choose for them, Save with nothing picked',
      note: 'Refused in place, nothing sent.',
      opened: { kind: 'chooseFor', personId: 'bea-mensah', press: true },
    }),
  chooseForChildren: () =>
    start({
      name: 'Choose for them, a Children only variant',
      note: 'Kojo Asante: Jollof rice offers its children’s variants, which guests never see.',
      opened: {
        kind: 'chooseFor',
        personId: 'kojo-asante',
        courseId: 'k2',
        dishId: 'k2-jollof',
        variantId: 'v-plain',
      },
    }),
  chooseForRuledOut: () =>
    start({
      name: 'Choose for them, every dish ruled out',
      note: 'Kwame Asante, from his Needs the host row on Main: each dish keeps its Allergy mark and can still be picked.',
      opened: { kind: 'chooseFor', personId: 'kwame-asante', courseId: 'k2' },
    }),
  chooseForStarter: () =>
    start({
      name: 'Choose for them, on a course that asks nothing',
      note: 'Elena Rossi, from Needs the host on the starter: Full bowl and Children’s portion carry the Allergy mark; Let the kitchen choose does not.',
      opened: { kind: 'chooseFor', personId: 'elena-rossi', courseId: 'k1' },
    }),
  chooseForOverride: () =>
    start({
      name: 'The override question',
      note: 'Kwame picked Jollof rice, Chicken, which contains celery.',
      opened: {
        kind: 'chooseFor',
        personId: 'kwame-asante',
        courseId: 'k2',
        dishId: 'k2-jollof',
        variantId: 'v-chicken',
        press: true,
      },
    }),
  chooseForOverridden: () =>
    start({
      name: 'Picked anyway, recorded as yours',
      note: 'The green line after Pick it anyway.',
      opened: {
        kind: 'chooseFor',
        personId: 'kwame-asante',
        courseId: 'k2',
        dishId: 'k2-jollof',
        variantId: 'v-chicken',
        press: true,
        confirm: true,
      },
    }),
  chooseForRefused: () =>
    start({
      name: 'Choose for them, refused (403)',
      note: 'The role lost Guests manage while the dialog was open.',
      opened: {
        kind: 'chooseFor',
        personId: 'bea-mensah',
        dishId: 'ev-wrap',
        variantId: 'v-beef',
        press: true,
        refuses: true,
      },
    }),
  chooseForNotStated: () =>
    start({
      name: 'Choose for them, a dish whose allergens were never stated (sc-87421)',
      note: 'Kwame has peanuts and celery recorded. Puff-puff never stated its allergens, so it is ruled out for him with the Allergy mark and “Allergens not stated. You can still pick it.” Nothing says what it contains.',
      world: notStatedPicks(),
      opened: { kind: 'chooseFor', personId: 'kwame-asante', courseId: 'k3' },
    }),
  chooseForNotStatedOverride: () =>
    start({
      name: 'The override question, allergens never stated (sc-87421)',
      note: 'Kwame picked Puff-puff. The title is his record; the body makes no claim about the dish.',
      world: notStatedPicks(),
      opened: { ...KWAME_PUFF, press: true },
    }),
  chooseForNotStatedOverridden: () =>
    start({
      name: 'Picked anyway, allergens never stated (sc-87421)',
      note: 'The green line after Pick it anyway on Puff-puff: nobody has stated what is in it.',
      world: notStatedPicks(),
      opened: { ...KWAME_PUFF, press: true, confirm: true },
    }),
  picksNotStatedHost: () =>
    start({
      name: 'Needs the host, a pick whose allergens were never stated (sc-87421)',
      note: 'Kojo picked Puff-puff before celery was recorded. His Needs the host line says it has no allergens stated, not that it contains celery.',
      world: notStatedPicks(true),
    }),
  chooseWho: () =>
    start({
      name: 'Choose who gets it, on a course guests choose',
      note: 'Jollof rice, Children’s portion: Tobi and Ife ticked.',
      opened: KOJO_KIDS,
    }),
  chooseWhoStarter: () =>
    start({
      name: 'Choose who gets it, on a course that asks nothing',
      note: 'Catfish pepper soup, Children’s portion: Tobi, Ife and Sasha ticked.',
      opened: { kind: 'chooseWho', courseId: 'k1', dishId: 'k1-pepper', variantId: 'v-small' },
    }),
  chooseWhoUntick: () =>
    start({
      name: 'Choose who gets it, unticking',
      note: 'Sasha unticked on the starter goes back to Full bowl; Kojo ticked.',
      opened: {
        kind: 'chooseWho',
        courseId: 'k1',
        dishId: 'k1-pepper',
        variantId: 'v-small',
        toggle: ['sasha-petrova', 'kojo-asante'],
      },
    }),
  chooseWhoOverride: () =>
    start({
      name: 'Choose who gets it, the override question',
      note: 'Kojo ticked for Children’s portion, which contains celery.',
      opened: { ...KOJO_KIDS, toggle: ['kojo-asante'], press: true },
    }),
  chooseWhoSaved: () =>
    start({
      name: 'Choose who gets it, saved',
      note: 'Kojo given Children’s portion anyway; the figures move.',
      opened: { ...KOJO_KIDS, toggle: ['kojo-asante'], press: true, confirm: true },
    }),
  chooseWhoRefused: () =>
    start({
      name: 'Choose who gets it, refused (403)',
      note: 'Nothing was saved.',
      opened: { ...KOJO_KIDS, toggle: ['ife-adeyemi'], press: true, refuses: true },
    }),
  picksDefaultBefore: () =>
    start({
      name: 'A default, before its date (sc-1362)',
      note: 'Main’s default is Jollof rice, Chicken, by Friday, Oct 16. Defaulted shows with 0 already, the line under Main names the default, and Who hasn’t picked opens with those never given it: Kojo for an allergy, Bea for Vegetarian, Nadia for an Other diet.',
      world: withDefaults(samplePicks(), BEFORE_DATE),
    }),
  picksDefaultAfter: () =>
    start({
      name: 'A default, after its date (sc-1362)',
      note: 'Saturday, Oct 17: Kofi and Ivan, coming with no Main and nothing to exclude them, are defaulted, worked out and never stored. They count as picks in, show under Defaulted, and are listed in Given the default.',
      world: withDefaults(samplePicks(), AFTER_DATE),
      demo: true,
    }),
  picksDefaultExcluded: () =>
    start({
      name: 'Never given the default, listed first (sc-1362)',
      note: 'Main and Dessert both defaulted: Who hasn’t picked holds only the people never given a default, each once, with the reason on each course.',
      world: withDefaults(samplePicks(), AFTER_DATE, true),
    }),
  picksDefaultReadOnly: () =>
    start({
      name: 'A default, after its date, Guests read only (sc-1362)',
      note: 'Given the default lists names without Choose for them. Without Guests read it is hidden, as Who hasn’t picked is.',
      world: withDefaults(samplePicks(), AFTER_DATE),
      access: 'read',
    }),
  chooseForDefaulted: () =>
    start({
      name: 'Choose for a defaulted person (sc-1362)',
      note: 'Kofi Mensah, from Given the default: Main opens at its default, Jollof rice, Chicken.',
      world: withDefaults(samplePicks(), AFTER_DATE),
      opened: { kind: 'chooseFor', personId: 'kofi-mensah', given: true },
    }),
  chooseForDefaultedSaved: () =>
    start({
      name: 'Chosen for them (sc-1362)',
      note: 'Suya wrap, Beef, saved for Kofi: he moves from Defaulted to Chosen and off Given the default. Saving the default itself would do the same.',
      world: withDefaults(samplePicks(), AFTER_DATE),
      opened: {
        kind: 'chooseFor',
        personId: 'kofi-mensah',
        given: true,
        dishId: 'ev-wrap',
        variantId: 'v-beef',
        press: true,
      },
    }),
} satisfies Record<string, () => PicksStart>;

export type PicksStateName = keyof typeof STATES;

export const isPicksState = (raw: string | null): raw is PicksStateName =>
  raw != null && Object.hasOwn(STATES, raw);

export const picksStart = (name: PicksStateName): PicksStart => STATES[name]();

/** With a course, its own list, as the Menu's Who hasn't picked opens it. */
export const picksAt = (state: PicksStateName, courseId: string | null = null): string =>
  `/demo/events/${MENU_EVENT}/menu?state=${state}${courseId == null ? '' : `&course=${courseId}`}`;

const link = (state: PicksStateName): DemoLink => ({
  to: picksAt(state),
  name: STATES[state]().name,
});

export const PICKS_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The picks on the Menu’s rows',
    states: [
      { to: coursesAt('menuPicks'), name: 'The menu with its picks' },
      { to: coursesAt('menuPicksReadOnly'), name: 'The menu with its picks, read only' },
    ],
  },
  {
    name: 'See picks, and who sees what',
    states: (
      [
        'picks',
        'picksReadOnly',
        'picksCountsOnly',
        'picksLoading',
        'picksRefreshing',
        'picksStale',
        'picksEmpty',
        'picksAllIn',
        'picksHeld',
        'picksMenuChanged',
      ] as const
    ).map(link),
  },
  {
    name: 'Write to them, from Who hasn’t picked (sc-216604)',
    states: [
      { to: coursesAt('menuWrite'), name: 'The menu, Who hasn’t picked on each open course' },
      link('writeAll'),
      { to: picksAt('writeAll', 'k2'), name: 'Main’s own list: one guest' },
      { to: picksAt('writeAll', 'k3'), name: 'Dessert’s own list: three guests' },
      { to: picksAt('writeAll', 'k1'), name: 'Starter’s own list, closed: no Write to them' },
      { to: picksAt('writeLastWhile', 'k2'), name: 'Main’s own list, open with nobody missing' },
      { to: picksAt('writeAllClosed', 'k2'), name: 'Main’s own list, closed: no Write to them' },
      ...(
        [
          'writeOpened',
          'writeNobody',
          'writeAllClosed',
          'writeCannot',
          'writeLastBefore',
          'writeLastWhile',
        ] as const
      ).map(link),
    ],
  },
  {
    name: 'Choose for them',
    states: (
      [
        'chooseFor',
        'chooseForBlank',
        'chooseForChildren',
        'chooseForRuledOut',
        'chooseForStarter',
        'chooseForOverride',
        'chooseForOverridden',
        'chooseForRefused',
      ] as const
    ).map(link),
  },
  {
    name: 'A dish whose allergens were never stated (sc-87421)',
    states: (
      [
        'chooseForNotStated',
        'chooseForNotStatedOverride',
        'chooseForNotStatedOverridden',
        'picksNotStatedHost',
      ] as const
    ).map(link),
  },
  {
    name: 'A course’s default (sc-1362)',
    states: (
      [
        'picksDefaultBefore',
        'picksDefaultAfter',
        'picksDefaultExcluded',
        'picksDefaultReadOnly',
        'chooseForDefaulted',
        'chooseForDefaultedSaved',
      ] as const
    ).map(link),
  },
  {
    name: 'Choose who gets it, on a Children only variant',
    states: (
      [
        'chooseWho',
        'chooseWhoStarter',
        'chooseWhoUntick',
        'chooseWhoOverride',
        'chooseWhoSaved',
        'chooseWhoRefused',
      ] as const
    ).map(link),
  },
];
