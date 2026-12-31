import {
  ApiError,
  type DishAllergen,
  type EventMenu,
  type PicksClose,
  type PicksWaiting,
  type EventPicks,
  type MenuCourse,
  type MenuDish,
  type PickableGuest,
  type PicksCourse,
  type PicksRoomPerson,
} from '@soirely/api-client';

import { closedOf } from './guestMessages.ts';
import { roleHolds } from './organisations.ts';

export const shareOf = (n: number, room: number): number =>
  room === 0 ? 0 : Math.floor((n * 100) / room);

export function against(
  plate: readonly string[] | null,
  allergens: readonly string[],
): DishAllergen[] {
  return (
    plate == null ? allergens : allergens.filter((code) => plate.includes(code))
  ) as DishAllergen[];
}

export function plateOf(
  dish: MenuDish,
  variantId: string | null,
  optionIds: readonly string[],
): string[] | null {
  const variant = dish.variants.find((one) => one.id === variantId);
  const base = dish.variants.length > 0 ? (variant?.allergens ?? []) : dish.allergens;
  if (base == null) return null;
  const options = dish.choices
    .flatMap((choice) => choice.options)
    .filter((option) => optionIds.includes(option.id))
    .flatMap((option) => option.allergens);

  return [...new Set([...base, ...options])];
}

export function dishRuledOut(dish: MenuDish, person: PicksRoomPerson): DishAllergen[] {
  if (dish.variants.length === 0) return against(plateOf(dish, null, []), person.allergens);
  const each = dish.variants
    .filter((variant) => variant.for === 'everyone')
    .map((variant) => against(variant.allergens, person.allergens));

  return each.length > 0 && each.every((one) => one.length > 0) ? [...new Set(each.flat())] : [];
}

export function mealPickName(
  dish: MenuDish,
  variantId: string | null,
  optionIds: readonly string[],
) {
  const variant = dish.variants.find((one) => one.id === variantId);
  const options = dish.choices
    .flatMap((choice) => choice.options)
    .filter((option) => optionIds.includes(option.id))
    .map((option) => option.name);

  return [dish.name, variant?.name, ...options].filter(Boolean).join(', ');
}

export const menuCourseOf = (menu: EventMenu, courseId: string): MenuCourse | undefined =>
  menu.courses.find((one) => one.id === courseId);

export const picksCourseOf = (picks: EventPicks, courseId: string): PicksCourse | undefined =>
  picks.courses.find((one) => one.id === courseId);

export function sumOf(course: PicksCourse): number {
  return (
    course.rows
      .filter((row) => row.kind === 'dish')
      .reduce((sum, row) => sum + row.chosen + row.defaulted, 0) +
    course.kitchen +
    course.skipped +
    course.needsHost +
    course.notChosen
  );
}

/** Who is in Needs the host for a course: those the host must choose for, and those a menu change flagged for an added allergen. */
export const courseHostCount = (course: PicksCourse): number =>
  course.needsHost + course.menuChangedAllergen;

export const hostCount = (picks: EventPicks): number =>
  picks.courses.reduce((sum, course) => sum + courseHostCount(course), 0);

/** A course default's words, "Jollof rice, Chicken": the dish, its variant and its options, from the menu. */
export function defaultPick(
  menu: EventMenu,
  given: { course: string; dish: string; variant: string | null; options: readonly string[] },
): string {
  const dish = menuCourseOf(menu, given.course)?.dishes.find((one) => one.id === given.dish);

  return dish == null ? '' : mealPickName(dish, given.variant, given.options);
}

/** Why a person is never given a default: an allergy, an Other diet, or a named diet the default doesn't meet. */
export const excludedOf = (reason: string): 'allergy' | 'other' | 'diet' =>
  reason === 'allergy' ? 'allergy' : reason === 'other' ? 'other' : 'diet';

/** The Menu header's close (sc-3905): the earliest of the courses still open, or the last once all have closed; null while no course asks guests anything. */
export function menuClose(
  courses: readonly { picksClose: PicksClose | null }[],
): PicksClose | null {
  const closes = courses
    .flatMap((course) => (course.picksClose == null ? [] : [course.picksClose]))
    .sort((one, other) => Date.parse(one.at) - Date.parse(other.at));
  const open = closes.filter((close) => !close.closed);

  return open[0] ?? closes.at(-1) ?? null;
}

/** The open courses close on different days (sc-1362): the header reads "picks close from {date}". */
export function menuCloseFrom(courses: readonly { picksClose: PicksClose | null }[]): boolean {
  const open = courses.flatMap((course) =>
    course.picksClose == null || course.picksClose.closed ? [] : [course.picksClose.at],
  );

  return new Set(open).size > 1;
}

export type WaitingPerson = PicksWaiting['people'][number];

/** Who hasn't picked, split as sc-1362 shows it: the people never given a default first, apart from the parties, then each party's others. */
export function waitingSplit(waiting: readonly PicksWaiting[]): {
  never: WaitingPerson[];
  parties: PicksWaiting[];
} {
  return {
    never: waiting.flatMap((party) => party.people.filter((one) => one.excluded.length > 0)),
    parties: waiting
      .map((party) => ({
        ...party,
        people: party.people.filter((one) => one.excluded.length === 0),
      }))
      .filter((party) => party.people.length > 0),
  };
}

/** The lead of each party with a pick guests can still make themselves (sc-216604): a first pick or a Menu changed one, on an open course that asks them, or on `courseId` alone. */
export function leadsOwing(
  picks: Pick<EventPicks, 'courses' | 'waiting'>,
  courseId: string | null,
): string[] {
  const open = new Set(
    picks.courses
      .filter(
        (course) =>
          !course.asksNothing && !course.closed && (courseId == null || course.id === courseId),
      )
      .map((course) => course.id),
  );

  return (picks.waiting ?? [])
    .filter((party) =>
      party.people.some(
        (person) =>
          person.courses.some((id) => open.has(id)) ||
          person.changed.some((one) => open.has(one.course)),
      ),
    )
    .map((party) => party.id);
}

export function writesFromPicks(
  event: { permissions: readonly string[] } & Parameters<typeof closedOf>[0],
  now: Date,
): boolean {
  return roleHolds(event, 'messages.manage') && closedOf(event, now) == null;
}

/** Who Write to them chooses: the leads owing a pick whom Choose guests lists. */
export function leadsToWriteTo(
  picks: Pick<EventPicks, 'courses' | 'waiting'>,
  courseId: string | null,
  guests: readonly { id: string }[],
): string[] {
  const listed = new Set(guests.map((guest) => guest.id));

  return leadsOwing(picks, courseId).filter((id) => listed.has(id));
}

export type WriteToThemPress =
  | { kind: 'write'; leads: string[] }
  | { kind: 'nobody'; withdrawn: boolean; picks: EventPicks; guests: PickableGuest[] }
  | { kind: 'refused' }
  | { kind: 'failed' };

/** Write to them, pressed: who is written to is worked out from what `read` finds now, not from the list on screen. */
export async function pressWriteToThem(
  read: () => Promise<
    readonly [EventPicks, PickableGuest[], Parameters<typeof writesFromPicks>[0]]
  >,
  courseId: string | null,
  now: Date,
): Promise<WriteToThemPress> {
  try {
    const [picks, guests, event] = await read();
    const allowed = writesFromPicks(event, now);
    const leads = allowed ? leadsToWriteTo(picks, courseId, guests) : [];

    return leads.length > 0
      ? { kind: 'write', leads }
      : { kind: 'nobody', withdrawn: !allowed, picks, guests };
  } catch (failure) {
    return failure instanceof ApiError && (failure.status === 403 || failure.status === 404)
      ? { kind: 'refused' }
      : { kind: 'failed' };
  }
}

/** How many on a course were given its default: the defaulted figures of its dish rows. */
export const defaultedOn = (course: PicksCourse): number =>
  course.rows.filter((row) => row.kind === 'dish').reduce((sum, row) => sum + row.defaulted, 0);

/** A course shows the Defaulted column once it has a default, or anyone defaulted on it. */
export const showsDefaulted = (course: PicksCourse): boolean =>
  course.default != null || course.rows.some((row) => row.defaulted > 0);

/** Where a person unticked on Choose who gets it goes (sc-3909): the course's Everyone variant on a course that asks nothing, Needs the host when that rules them out too, else not chosen. */
export function goesBackTo(
  course: Pick<PicksCourse, 'asksNothing'>,
  dish: MenuDish | undefined,
  person: Pick<PicksRoomPerson, 'allergens'>,
): { kind: 'notChosen' } | { kind: 'needsHost' } | { kind: 'dish'; name: string } {
  if (!course.asksNothing || dish == null) return { kind: 'notChosen' };
  const everyone = dish.variants.find((one) => one.for === 'everyone');
  const plate = everyone == null ? dish.allergens : everyone.allergens;
  if (against(plate, person.allergens).length > 0) return { kind: 'needsHost' };

  return { kind: 'dish', name: everyone?.name ?? dish.name };
}
