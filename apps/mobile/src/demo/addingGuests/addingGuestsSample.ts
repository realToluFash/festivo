import type { NumberKind, PickedPerson } from '@soirely/domain';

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

export const MANY: readonly PickedPerson[] = [
  ...SIX,
  ...LAST.flatMap((last) => FIRST.map((first) => `${first} ${last}`)).map((name, at) =>
    person(name, [[`+44 131 496 0${String(at).padStart(3, '0')}`, 'mobile']]),
  ),
];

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
