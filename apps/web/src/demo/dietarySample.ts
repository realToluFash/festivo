import type { Diet } from './guestKitchenWords.ts';
import type { NamedAllergen, Need, Person } from './dietaryNeeds.ts';

/** sc-3916's sample room, kept apart from the rule so the Menu's states can load it without the rule's imports. */
export const rowKey = (need: Need): string => `${need.kind}:${need.code}`;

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
  /** Which read failed: the first, so nothing is shown, or a refresh, so the figures read at readAt are kept. */
  fails: 'first' | 'refresh' | null;
  readAt: string;
}

export function dietaryStart(over: Partial<DietaryStart> = {}): DietaryStart {
  return {
    people: samplePeople(),
    names: true,
    open: [],
    loading: false,
    fails: null,
    readAt: '19:42',
    ...over,
  };
}
