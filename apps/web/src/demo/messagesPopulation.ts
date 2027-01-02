import type { Reply, SampleGuest } from './messagesTo.ts';
import { crowdName } from './sampleNames.ts';

const one = (
  name: string,
  reply: Reply,
  group: string | null,
  email: boolean,
  mobile: boolean,
  invited = true,
): SampleGuest => ({ name, reply, invited, group, email, mobile });

/** [group, reply, how many, with an email, with a mobile], the rest of the 142 by these sums. */
const CELLS: readonly [string | null, Reply, number, number, number][] = [
  ['family', 'coming', 10, 10, 4],
  ['family', 'notComing', 1, 1, 0],
  ['family', 'notSure', 1, 1, 1],
  ['oldSchool', 'coming', 9, 9, 3],
  ['oldSchool', 'none', 2, 2, 1],
  ['oldSchool', 'notComing', 1, 1, 0],
  ['work', 'coming', 16, 15, 6],
  ['work', 'notComing', 4, 3, 1],
  ['work', 'notSure', 2, 2, 0],
  [null, 'coming', 56, 53, 13],
  [null, 'none', 17, 15, 5],
  [null, 'notComing', 6, 5, 2],
  [null, 'notSure', 4, 4, 1],
];

function populated(): SampleGuest[] {
  let at = 0;
  const made = CELLS.flatMap(([group, reply, count, emails, mobiles]) =>
    Array.from({ length: count }, (_, index) => {
      at += 1;

      return one(crowdName(at - 1), reply, group, index < emails, index >= count - mobiles);
    }),
  );

  return [
    one('Abena Mensah', 'none', 'family', true, true),
    one('Chidi Okeke', 'none', 'family', true, false),
    one('Grace Adeyemi', 'none', 'family', false, true),
    one('Ifeoma Bello', 'none', 'family', true, true),
    one('Kofi Asante', 'none', 'family', false, false),
    one('Yetunde Bakare', 'none', 'family', true, false),
    ...['Bisi Adewale', 'Camille Dubois', 'Kemi Bankole', 'Kwame Mensah', 'Lucía Ortega'].map(
      (name) => one(name, 'coming', null, true, true),
    ),
    one('Joaquín Ruiz', 'none', null, false, false, false),
    one('Mei Lin Chen', 'none', null, false, false, false),
    ...made,
  ];
}

/** Who replied for a party that still owes a choice on an open course, by group: nobody in Work (sc-216614). */
const OWING: Readonly<Record<string, number>> = { family: 2, oldSchool: 3 };
const OWING_TOO = new Set(['Camille Dubois', 'Kwame Mensah']);

function withMeals(guests: readonly SampleGuest[]): SampleGuest[] {
  const left = { ...OWING };

  return guests.map((guest) => {
    const inGroup = guest.group == null ? 0 : (left[guest.group] ?? 0);

    if (guest.reply !== 'coming' || (inGroup === 0 && !OWING_TOO.has(guest.name))) return guest;
    if (guest.group != null) left[guest.group] = inGroup - 1;

    return { ...guest, mealPending: true };
  });
}

/** The wedding's 142 guests, each with their reply, invitation, group, channels and whether their party owes a meal choice. */
export const POPULATION: readonly SampleGuest[] = withMeals(populated());
/** Who replied for a party with somebody coming and no seat yet (sc-216615): their own seat, or a companion's. */
export const NEEDS_SEAT: ReadonlySet<string> = new Set([
  'Camille Dubois',
  'Carmen Alves',
  'Hana Diallo',
  'Kemi Bankole',
  'Lucía Ortega',
  'Uche Okafor',
]);
