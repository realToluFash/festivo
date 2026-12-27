import type { AddGuestState } from './addGuestRules.ts';

const WHAT: Record<AddGuestState, string> = {
  blank:
    'Five cards, Full name the only field marked Required; the tip beside its helper line says adding sends nothing; the quick ways follow Who',
  filled:
    'Kelechi Nwosu with three needs noted, a private note that is not counted, one named companion and one with no name yet',
  otherBlank: 'Access Other ticked with only spaces in its box: Needs says 2 noted',
  otherRefused: 'Add pressed on that blank Other: Say which, and Add is refused',
  companion:
    'Obinna Eze’s own sheet: change something, turn the iPad, raise the keys; Cancel asks before it loses a change',
  companionBlank: 'A place with no name: Done keeps it, and the row says whose guest they are',
  unnamed: 'Three places with no name, called the same on screen and told apart by a screen reader',
  ten: 'Ten companions: the add row gives way to the reason',
  removedNamed:
    'Obinna Eze removed: the strip under the card names him, and Undo puts him back first',
  removedUnnamed: 'The place with no name removed: Companion removed, and Undo puts it back',
  noName: 'Add pressed with no name: the notice, the line under Full name, and the cursor in it',
  wrong: 'An address and a number that cannot be right, each saying so under itself',
  duplicate: 'Marta Silva is already on the list: Change the name is the filled button',
  discard: 'Cancel with something typed: Keep editing is the filled button',
  offline:
    'Add pressed offline: every detail stays; pick Online at the foot and nothing is added until Add is pressed again',
  checking: 'The answer never came: Soirely checks, with what was sent; pick how it answers',
  unconfirmed: 'Still not known: Check again, or Send again, which adds the guest once at most',
  noResend: 'Still not known and not safe to send again: Check again only',
  refused: 'The check found it was not added: the form is back with every detail',
  refusedSame: 'A second Marta Silva, not added: Add asks about the name again',
  added: 'Kelechi Nwosu added with no companions',
  addedOne: 'Added with one companion who has no name yet: they are counted',
  addedTwo: 'Added with two companions, one of them with no name yet',
};

const TITLES: Record<AddGuestState, string> = {
  blank: 'Blank',
  filled: 'Filled',
  otherBlank: 'Needs count · Other left blank',
  otherRefused: 'Needs · blank Other refused',
  companion: 'A companion’s sheet',
  companionBlank: 'A companion’s sheet · no name',
  unnamed: 'Three companions with no name',
  ten: 'Ten companions',
  removedNamed: 'Companion removed · named',
  removedUnnamed: 'Companion removed · no name',
  noName: 'Refused · no name',
  wrong: 'Refused · address and number',
  duplicate: 'Already on the list',
  discard: 'Discard your changes?',
  offline: 'Offline before it was sent',
  checking: 'Checking whether it was added',
  unconfirmed: 'Not confirmed',
  noResend: 'Not confirmed · no Send again',
  refused: 'Checked · not added',
  refusedSame: 'Checked · not added, same name',
  added: 'Added · no companions',
  addedOne: 'Added · one companion',
  addedTwo: 'Added · two companions',
};

/** sc-190516's states, each on a phone, an iPad upright and an iPad on its side. */
export const ADD_GUEST_BOARDS = (Object.keys(TITLES) as AddGuestState[]).map((state) => ({
  title: `Add guest · ${TITLES[state]}`,
  what: WHAT[state],
  href: `/demo/add-guest?state=${state}`,
}));
