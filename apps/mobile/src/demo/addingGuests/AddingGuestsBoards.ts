import { STATE_KEYS, type StateKey, stateHref } from './addingGuestsStates.ts';

export interface AddingGuestsBoard {
  title: string;
  what: string;
  href: string;
}

const BOARDS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  top: [
    'The way in: the guest list',
    '+ opens Add guest, and from there both ways in; search and filter first to see both cleared after a save (board 1)',
  ],
  scrolled: ['The guest list, scrolled', '+ stays on the line that stays (board 2)'],
  between: ['Between two groups', 'The same line, as the next group arrives (board 3, a phone)'],
  search: ['A search that finds nobody', '“weber” is not on the list yet (board 4)'],
  filter: ['The filter open', 'As the guest list draws it (board 5)'],
  empty: ['No guests yet', 'Add guest, From contacts and Paste, each of which opens (board 6)'],
  view: ['For a member who can view', 'No +, so no way in (board 7)'],
  form: [
    'Add guest',
    'From contacts opens the picker, Paste opens a pasted list; the rest of the form is its own demo (board 8)',
  ],
  refused: [
    'Without access to contacts',
    'An older Android: the line says why, and the picker gives one person at a time (board 9)',
  ],
  picker: ['The phone’s own picker', 'A place-holder: Done picks six people (board 10)'],
  'choose-people': [
    'Choose people',
    'Soirely’s own list, for an Android with no picker for many: search, tick, and Review (board 11)',
  ],
  review: [
    'Six people in review',
    'Three to fix and one whose name is on the list; every row opens, and nothing is added until Add (board 12)',
  ],
  opened: ['A row open', 'Dr Kofi Asante, with three numbers to choose from (board 13)'],
  number: [
    'Choose a number',
    'Cancel, a swipe down or a press outside keep the row as it was (board 14)',
  ],
  'to-fix': [
    'Add pressed with rows to fix',
    'The count stays over Add, and Next goes through the rows in turn (board 15)',
  ],
  many: ['More than 250 picked', 'The first 250 are here, and 62 are still to pick (board 16)'],
  removed: ['Everyone removed', 'Pick from contacts opens the picker again (board 17)'],
  leave: ['Cancel asks', 'Discard, or keep reviewing (board 18)'],
  adding: ['Adding', 'The answer comes after twelve seconds here, two elsewhere (board 19)'],
  failed: ['Not added', 'The rows stay as they were left, and Add tries again (board 20)'],
  offline: ['Offline', 'The rows stay, and Add tries again (board 21)'],
  added: [
    'After adding',
    'Five guests and two companion places more; the list at its top, search cleared, All chosen (board 22)',
  ],
  included: ['Include anyway ticked', 'Kwame Mensah counts as a sixth guest (board 23)'],
  'same-name': ['Two contacts of one name', 'The second is left out until it is ticked (board 24)'],
  nobody: [
    'Nobody to add yet',
    'One contact, already on the list: Add waits for the tick (board 25)',
  ],
  'pick-again': ['Picking again', 'The picker over an emptied review (board 26)'],
  unconfirmed: [
    'The save was not confirmed',
    'The rows are held as they were sent; Add 5 guests repeats the same save (board 27)',
  ],
  'no-retry': ['Not confirmed, and no retry', 'Only the way back to Guests (board 28)'],
  'leave-unconfirmed': ['Leaving a save that can be retried', 'It says so first (board 29)'],
  'pasted-unconfirmed': ['A pasted list, not confirmed', 'The same for Paste a list (board 30)'],
  companion: ['The name of a companion', 'Adanna Nwosu, guest of Dr Emeka Nwosu (board 31)'],
  'guest-and-companion': [
    'The name of a guest and of a companion',
    'Both Funmi Ogunlesis are named (board 32)',
  ],
  'number-typed': [
    'A number typed by hand',
    'None of the contact’s own is ticked, so Use this number waits (board 33)',
  ],
  'leave-no-retry': ['Leaving a save with no retry', 'It says so first (board 34)'],
  pasted: ['A pasted list in review', 'Six rows, edited and added as contacts are (no board)'],
  'pasted-no-retry': ['A pasted list, with no retry', 'Only the way back to Guests (no board)'],
  'pasted-leave-unconfirmed': [
    'Leaving a pasted list that can be retried',
    'It says so first (no board)',
  ],
  'pasted-leave-no-retry': ['Leaving a pasted list with no retry', 'It says so first (no board)'],
  'still-running': [
    'Still not confirmed after a retry',
    'The first retry finds the save still running, the second has it confirmed: five are added once (no board)',
  ],
  'one-to-fix': [
    'One row left to fix',
    'At the largest text sizes it ends with the way to the end of the list, and keeps it once it is fixed (board 50)',
  ],
  'pasted-to-fix': [
    'A pasted list with three rows to fix',
    'At the largest text sizes a fixed row keeps Next while it is open and others wait (no board)',
  ],
  undo: [
    'A row removed',
    'One line where Dr Kofi Asante stood; Undo puts him back as he was (boards 53 to 55 and 72 to 74)',
  ],
  'undo-last': [
    'The last row removed',
    'The line over the empty review; Undo brings the review back (boards 56 and 93)',
  ],
  'undo-row': ['A row with no name removed', 'Its place says which (beside board 56)'],
  'undo-same-name': [
    'One of two rows with a name removed',
    'Its name and its place say which (beside board 56)',
  ],
  'undo-pasted': ['A row of a pasted list removed', 'The same line (beside board 56)'],
  'undo-pasted-last': ['The last row of a pasted list removed', 'The same line (no board)'],
};

export const ADDING_GUESTS_BOARDS: readonly AddingGuestsBoard[] = STATE_KEYS.map((state) => ({
  title: BOARDS[state][0],
  what: BOARDS[state][1],
  href: stateHref(state),
}));
