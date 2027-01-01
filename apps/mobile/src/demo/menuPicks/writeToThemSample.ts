import type { MenuWorld, Party, Person, Pick as Chosen } from './menuPicksModel.ts';

export const slug = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[^A-Za-z ]/g, '')
    .toLowerCase()
    .replace(/ /g, '-');

const dish = (dishId: string, variantId: string | null = null): Chosen => ({
  kind: 'dish',
  dishId,
  variantId,
  sideId: null,
});

const STARTER = dish('k1-groundnut');
const MAIN = dish('k2-wrap', 'v-beef');
const DESSERT = dish('k3-zobo');

type Row = readonly [
  name: string,
  starter: Chosen | null,
  main: Chosen | null,
  dessert: Chosen | null,
];

/** The AC's own four parties, whose leads Choose guests already lists: Starters closed, Main course and Dessert open. */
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

type Day = Pick<MenuWorld, 'courses' | 'today'>;

function worldOf(rows: readonly (readonly Row[])[], day: Day): MenuWorld {
  const parties: Party[] = [];
  const people: Person[] = [];
  const picks: Record<'k1' | 'k2' | 'k3', Record<string, Chosen>> = { k1: {}, k2: {}, k3: {} };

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

  return { ...day, people, parties, picks, held: 0 };
}

export const writeWorld = (day: Day): MenuWorld => worldOf(PARTIES, day);

/** Lucía's party the last that can still answer; Camille's is missing only the closed Starters. */
export const oneLeftWorld = (day: Day): MenuWorld => worldOf(PARTIES.slice(1, 3), day);

/** Camille's party alone: a name on the list, and nothing a guest can still pick. */
export const closedOnlyWorld = (day: Day): MenuWorld => worldOf(PARTIES.slice(2, 3), day);
