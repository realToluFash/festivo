import { NO_NEEDS, type NeedsTyped } from '@soirely/domain';

import type { Guest } from '../guestList/guestListRules.ts';
import { GROUPS, SORTED } from '../guestList/guestListSample.ts';
import { FOLASADE } from '../guestPage/guestPageSample.ts';
import { draftOf } from '../repeatingList/repeatingListRules.ts';
import { type CompanionDraft, EMPTY_DRAFT, type GuestDraft } from './guestFormRules.ts';

function needs(part: Partial<NeedsTyped>): NeedsTyped {
  return { ...NO_NEEDS, ...part };
}

function companions(...people: readonly Partial<Omit<CompanionDraft, 'key'>>[]) {
  return draftOf(people.map((one, at) => ({ key: at + 1, name: '', needs: NO_NEEDS, ...one })));
}

const OBINNA = {
  name: 'Obinna Eze',
  needs: needs({ allergies: ['sesame'], diet: ['vegetarian'] }),
};

export const KELECHI: GuestDraft = {
  ...EMPTY_DRAFT,
  fullName: 'Kelechi Nwosu',
  greetAs: 'Auntie Kelechi',
  group: GROUPS.bride,
  email: 'kelechi.nwosu@example.com',
  number: '7700 900456',
  needs: needs({
    allergies: ['peanuts', 'tree_nuts'],
    access: ['other'],
    otherAccess: 'A seat away from the band',
    note: 'Hard of hearing in the left ear.',
  }),
  companions: companions(OBINNA, {}),
};

export const TWO_ALLERGIES: GuestDraft = {
  ...KELECHI,
  needs: { ...KELECHI.needs, access: [], otherAccess: '' },
  companions: companions(),
};

/** Those two and an Other allergy with no words yet: Needs says 2 noted. */
export const OTHER_ALLERGY: GuestDraft = {
  ...TWO_ALLERGIES,
  needs: { ...TWO_ALLERGIES.needs, allergies: ['peanuts', 'tree_nuts', 'other'] },
};

export const BLANK_ACCESS: GuestDraft = {
  ...KELECHI,
  needs: { ...KELECHI.needs, otherAccess: '   ' },
};

export const THREE_UNNAMED: GuestDraft = {
  ...KELECHI,
  needs: { ...KELECHI.needs, note: '' },
  companions: companions({}, {}, {}),
};

export const TEN: GuestDraft = {
  ...KELECHI,
  needs: { ...KELECHI.needs, note: '' },
  companions: companions(
    OBINNA,
    { name: 'Adaeze Eze' },
    { name: 'Chidi Eze' },
    { name: 'Ebuka Eze' },
    { name: 'Ngozi Eze' },
    { name: 'Uzoma Eze' },
    { name: 'Zara Eze' },
    {},
    {},
    {},
  ),
};

export const NO_NAME: GuestDraft = {
  ...EMPTY_DRAFT,
  email: KELECHI.email,
  number: KELECHI.number,
};

export const WRONG: GuestDraft = {
  ...KELECHI,
  email: 'kelechi.nwosu@example',
  number: '7700 90',
};

/** The longest name in the sample, with two coming with her. */
export const LONGEST: GuestDraft = {
  ...EMPTY_DRAFT,
  fullName: FOLASADE,
  companions: companions({}, {}),
};

/** The linguist's longest line, with two coming with her. */
export const OLUWAKEMI: GuestDraft = {
  ...LONGEST,
  fullName: 'Dr. Oluwakemi Adebola Adebayo',
};

export const OLUWAKEMI_AND_TWELVE: GuestDraft = {
  ...OLUWAKEMI,
  companions: companions(...Array.from({ length: 12 }, () => ({}))),
};

/** Already on the list, with the title he is listed by. */
export const EMEKA: GuestDraft = { ...EMPTY_DRAFT, fullName: 'Dr Emeka Nwosu' };

/** The event's 1,000 guests before Kelechi Nwosu, who is one of them in the guest list's own sample. */
export const BEFORE: readonly Guest[] = SORTED.filter((one) => one.name !== KELECHI.fullName);
