import { type EvCourse, writeCourses } from './menuCourses.ts';
import type { DishPick, Party, Person, Pick, PicksWorld } from './seePicks.ts';

/** sc-216604's sample, the AC's own: Starter closed, Main and Dessert open, and four parties whose leads Choose guests already lists. */
const dish = (dishId: string, variantId: string | null = null): DishPick => ({
  kind: 'dish',
  dishId,
  variantId,
  optionIds: [],
  how: 'guest',
});

const STARTER = dish('k1-suya');
const MAIN = dish('ev-wrap', 'v-beef');
const DESSERT = dish('k3-zobo');

type Row = readonly [name: string, starter: Pick | null, main: Pick | null, dessert: Pick | null];

const PARTIES: readonly (readonly Row[])[] = [
  [
    ['Bisi Adewale', STARTER, null, null],
    ['Femi Adewale', STARTER, null, null],
  ],
  [
    ['Lucía Ortega', STARTER, MAIN, DESSERT],
    ['Mateo Ortega', STARTER, MAIN, null],
  ],
  [
    ['Camille Dubois', STARTER, MAIN, DESSERT],
    ['Hugo Dubois', null, MAIN, DESSERT],
  ],
  [
    ['Kwame Mensah', STARTER, MAIN, { kind: 'changed', picked: 'Chin chin', clash: ['milk'] }],
    ['Efua Mensah', STARTER, MAIN, DESSERT],
  ],
];

const slug = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[^A-Za-z ]/gu, '')
    .toLowerCase()
    .replaceAll(' ', '-');

function worldOf(rows: readonly (readonly Row[])[]): PicksWorld {
  const parties: Party[] = [];
  const people: Person[] = [];
  const picks: Record<'k1' | 'k2' | 'k3', Record<string, Pick>> = { k1: {}, k2: {}, k3: {} };

  for (const party of rows) {
    const lead = (party[0] as Row)[0];
    const id = `p-${slug(lead)}`;

    parties.push({ id, replier: lead });
    for (const [name, starter, main, dessert] of party) {
      const person = slug(name);

      people.push({
        id: person,
        name,
        party: id,
        allergies: name === 'Kwame Mensah' ? ['milk'] : [],
        diets: [],
      });
      if (starter != null) picks.k1[person] = starter;
      if (main != null) picks.k2[person] = main;
      if (dessert != null) picks.k3[person] = dessert;
    }
  }

  return {
    courses: writeCourses().filter((course: EvCourse) => course.dishes.length > 0),
    people,
    parties,
    picks,
    held: 0,
    today: '2026-10-17',
    chooseBy: {},
    closed: ['k1'],
  };
}

export const writeWorld = (): PicksWorld => worldOf(PARTIES);

/** Every course closed, as the all-closed Menu reads it: the names stay, and nothing a guest can still pick. */
export const allClosedWorld = (): PicksWorld => ({
  ...writeWorld(),
  today: '2026-10-20',
  closed: ['k1', 'k2', 'k3'],
});

/** Lucía's party the last that can still answer; Camille's is missing only the closed Starter. */
export const oneLeftWorld = (): PicksWorld => worldOf(PARTIES.slice(1, 3));

/** Camille's party alone: a name on the list, and nothing a guest can still pick. */
export const closedOnlyWorld = (): PicksWorld => worldOf(PARTIES.slice(2, 3));
