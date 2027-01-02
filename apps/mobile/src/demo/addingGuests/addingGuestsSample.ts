import { MOST_PICKED, type NumberKind, type PickedPerson } from '@soirely/domain';

import { type Guest, byName } from '../guestList/guestListRules.ts';
import { GROUPS, SORTED } from '../guestList/guestListSample.ts';

function person(
  name: string,
  numbers: readonly (readonly [string, NumberKind])[],
  email: string | null = null,
): PickedPerson {
  return {
    name,
    numbers: numbers.map(([number, kind]) => ({ number, kind, label: '' })),
    email,
  };
}

const BIMPE = person('Bimpe Adeyemi', [['+44 20 7946 0877', 'mobile']], 'bimpe@adeyemi.example');
const KOFI = person('Dr Kofi Asante', [
  ['+233 24 412 8890', 'mobile'],
  ['+233 30 221 0045', 'work'],
  ['+233 30 277 1180', 'home'],
]);
const HANNAH = person('Hannah Weber', [['0151 23', 'mobile']]);
const KWAME = person('Kwame Mensah', [['+44 20 7946 0412', 'mobile']]);
const LOLA = person('Lola Martins', [['+44 113 496 0120', 'mobile']]);
const MARIAM = person('Mariam Diallo', [['+33 6 12 34 56 78', 'mobile']], 'mariam.diallo@orange');
const NAMELESS = person('', [['+44 161 496 0233', 'mobile']]);
const SADE = person('Sade Okonkwo', [['+44 141 496 0745', 'mobile']]);

export const SIX = [BIMPE, KOFI, HANNAH, KWAME, MARIAM, NAMELESS] as const;

export const SIX_FIXED: readonly PickedPerson[] = [
  BIMPE,
  KOFI,
  person('Hannah Weber', [['+44 151 496 0151', 'mobile']]),
  KWAME,
  person('Mariam Diallo', [['+33 6 12 34 56 78', 'mobile']], 'mariam.diallo@orange.example'),
  person('Nkechi Eze', [['+44 161 496 0233', 'mobile']]),
];

/** The same without the one who is on the guest list already, so that they are five on an empty list too. */
export const FIVE_NEW = SIX_FIXED.filter((one) => one !== KWAME);

export const SAME_NAME: readonly PickedPerson[] = [
  person('Ifeoma Chukwu', [['+44 20 7946 0310', 'mobile']], 'ifeoma@chukwu.example'),
  person('Ifeoma Chukwu', [['+44 121 496 0684', 'mobile']]),
  SADE,
];

export const ONLY_KWAME: readonly PickedPerson[] = [KWAME];
export const ONLY_ADANNA: readonly PickedPerson[] = [
  person('Adanna Nwosu', [['+44 20 7946 0458', 'mobile']]),
];
export const ONLY_FUNMI: readonly PickedPerson[] = [
  person('Funmi Ogunlesi', [['+44 151 496 0733', 'mobile']], 'funmi@ogunlesi.example'),
];
/** What the phone's own picker gives without access to the contacts: one person at a time. */
export const ONE_AT_A_TIME: readonly PickedPerson[] = [SADE];

/** Choose people's list, and who is ticked on it as it opens. */
export const CONTACTS: readonly PickedPerson[] = [
  BIMPE,
  KOFI,
  HANNAH,
  KWAME,
  LOLA,
  MARIAM,
  NAMELESS,
];
export const TICKED: readonly number[] = CONTACTS.flatMap((one, at) => (one === LOLA ? [] : [at]));

const FIRST = [
  'Aisha',
  'Benedikt',
  'Chidi',
  'Danielle',
  'Eoin',
  'Fernanda',
  'Gareth',
  'Harriet',
  'Ikenna',
  'Jocelyn',
  'Karim',
  'Lerato',
  'Matilde',
  'Nnamdi',
  'Oriana',
  'Priya',
  'Quentin',
  'Rosalind',
];
const LAST = [
  'Abernathy',
  'Brennan',
  'Cavendish',
  'Diakité',
  'Ferraro',
  'Gutiérrez',
  'Holloway',
  'Iversen',
  'Jankowski',
  'Kariuki',
  'Lindqvist',
  'McAllister',
  'Nakamura',
  'Oyebanji',
  'Petrov',
  'Rasmussen',
  'Sithole',
];

const MORE_LAST = [
  'Tavares',
  'Underwood',
  'Valverde',
  'Whitfield',
  'Xavier',
  'Yamamoto',
  'Zielinska',
  'Aldridge',
  'Beaumont',
  'Castellano',
  'Dunmore',
];

const madeOf = (lasts: readonly string[], from: number): PickedPerson[] =>
  lasts
    .flatMap((last) => FIRST.map((first) => `${first} ${last}`))
    .map((name, at) =>
      person(name, [[`+44 131 496 0${String(from + at).padStart(3, '0')}`, 'mobile']]),
    );

const CROWD = madeOf(LAST, 0);

/** Who the boards draw at the top of the last 62 of the 312. */
const NEXT = [
  person('Chinedu Obi', [['+44 20 7946 0611', 'mobile']], 'chinedu@obi.example'),
  person('Funke Ajayi', [['+44 20 7946 0624', 'mobile']]),
  person('Jean-Luc Fabre', [['+44 20 7946 0638', 'mobile']], 'jl.fabre@fabre.example'),
  person('Kelechi Uche', [['+44 20 7946 0645', 'mobile']]),
  person('Lindiwe Dube', [['+44 20 7946 0659', 'mobile']]),
  person('Marta Queiroz', [['+44 20 7946 0662', 'mobile']], 'marta@queiroz.example'),
  person('Olumide Bankole', [['+44 20 7946 0676', 'mobile']]),
  person('Zainab Sule', [['+44 20 7946 0683', 'mobile']]),
];

const FIRST_REVIEW = MOST_PICKED - SIX.length;
const crowded = (six: readonly PickedPerson[]): readonly PickedPerson[] => [
  ...six,
  ...CROWD.slice(0, FIRST_REVIEW),
  ...NEXT,
  ...CROWD.slice(FIRST_REVIEW, -NEXT.length),
];

/** 312 people. */
export const MANY = crowded(SIX);
/** The same with nothing to fix. */
export const MANY_FIXED = crowded(SIX_FIXED);
/** The same number with nobody on the guest list among them. */
export const MANY_NEW: readonly PickedPerson[] = [
  ...MANY_FIXED.filter((one) => one !== KWAME),
  ...CROWD.slice(-1),
];
/** Two whole reviews and one contact. */
export const TWICE_AND_ONE: readonly PickedPerson[] = [
  ...MANY_FIXED,
  ...madeOf(MORE_LAST, CROWD.length),
].slice(0, 2 * MOST_PICKED + 1);

/** Bimpe's two places are the review's as it is drawn; a contact brings none of its own. */
export const PLACES: Readonly<Record<string, number>> = { [BIMPE.name]: 2 };

export const PASTED_FIVE = [
  '1. Bimpe Adeyemi +44 20 7946 0877 bimpe@adeyemi.example + 2',
  '2. Dr Kofi Asante +233 24 412 8890',
  '3. Hannah Weber +44 151 496 0151',
  '4. Mariam Diallo +33 6 12 34 56 78 mariam.diallo@orange.example',
  '5. Nkechi Eze +44 161 496 0233',
].join('\n');

export const PASTED_SIX = `${PASTED_FIVE}\n6. Sade Okonkwo +44 141 496 0745`;

export const PASTED_TWELVE = [
  PASTED_SIX,
  '7. Lola Martins +44 113 496 0120',
  '8. Chinedu Obi +44 20 7946 0611',
  '9. Funke Ajayi +44 20 7946 0624',
  '10. Lindiwe Dube +44 20 7946 0659',
  '11. Marta Queiroz +44 20 7946 0662',
  '12. Zainab Sule +44 20 7946 0683',
].join('\n');

/** When the saves nobody confirmed were sent, and one of them last asked about: 09:32, 09:20, 09:25 and 09:38 in London. */
export const SENT_AT = '2026-10-24T08:32:00Z';
export const SENT_FIRST_AT = '2026-10-24T08:20:00Z';
export const SENT_BEFORE_AT = '2026-10-24T08:25:00Z';
export const CHECKED_AT = '2026-10-24T08:38:00Z';
/** The same minutes of the day before, so that their own day is up on the one the demo stands at. */
export const PAST = {
  pasted: '2026-10-23T08:38:00Z',
  sent: '2026-10-23T08:32:00Z',
  before: '2026-10-23T08:25:00Z',
} as const;
/** Either side of each of the last two's own day: 09:24, 09:26 and 09:33. */
export const TURNS = {
  first: '2026-10-24T08:24:00Z',
  between: '2026-10-24T08:26:00Z',
  after: '2026-10-24T08:33:00Z',
} as const;

export const PASTED_ONE = '1. Dr Kofi Asante +233 24 412 8890';

export const FUNMI = 'Funmi Ogunlesi';

/** One guest renamed, so that Funmi Ogunlesi is on the list herself as well as with Adebayo; every count stays as it is. */
export function withFunmi(guests: readonly Guest[] = SORTED): readonly Guest[] {
  const at = guests.findIndex(
    (guest) => guest.name === 'Fabio Jalloh' && guest.companions.length === 0,
  );
  if (at === -1) throw new Error('the guest who makes room for Funmi Ogunlesi has gone');

  return byName(
    guests.map((guest, index) =>
      index === at ? { ...guest, name: FUNMI, group: GROUPS.school } : guest,
    ),
  );
}

/** The guest somebody else adds while a save is on its way. */
export function withAnother(guests: readonly Guest[]): readonly Guest[] {
  return byName([
    ...guests,
    {
      id: 'another.1',
      name: 'Ngozi Adeleke',
      reply: 'noReply',
      invited: false,
      group: null,
      allergies: [],
      needs: [],
      companions: [],
      changed: false,
    },
  ]);
}
