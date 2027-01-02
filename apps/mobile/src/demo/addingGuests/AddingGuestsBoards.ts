import { DAYS, type DayKey } from './addingGuestsDays.ts';
import { STATE_KEYS, type StateKey, stateHref } from './addingGuestsStates.ts';

export interface AddingGuestsBoard {
  title: string;
  what: string;
  href: string;
}

type Undated = Exclude<StateKey, DayKey>;

const BOARDS: Readonly<Record<Undated, readonly [title: string, what: string]>> = {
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
  'older-android': [
    'Add guest on Android 16 or earlier',
    'What Soirely reads and what it is sent, said before the phone asks and just the same once access is given; From contacts then opens Choose people (no board)',
  ],
  'older-android-empty': [
    'No guests yet, on Android 16 or earlier',
    'The same words in place of the note under From contacts, which opens Choose people without Add guest (no board)',
  ],
  refused: [
    'Without access to contacts',
    'Android 16 or earlier: the line over it is the same, a notice says why, and the picker gives one person at a time (board 9)',
  ],
  'refused-empty': [
    'No guests yet, without access to contacts',
    'Android 16 or earlier: the same words, and From contacts opens the picker for one person (no board)',
  ],
  picker: ['The phone’s own picker', 'A place-holder: Done picks six people (board 10)'],
  'choose-people': [
    'Choose people',
    'Soirely’s own list, for an Android with no picker for many: search, tick, and Review (board 11)',
  ],
  review: [
    'Six people in review',
    'Three to fix and one whose name is on the list; every row opens, and nothing is added until Add (board 12). At the largest text only Cancel stays, and the event’s line leads the page (screen 13)',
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
  'undo-pasted-last': ['The last row of a pasted list removed', 'The same line (not drawn)'],
  'many-fixed': [
    '312 picked, the first 250 ready',
    'Add 249 guests, and the guest list says who is still to review (boards 16 and 75)',
  ],
  'many-late': [
    '312 picked, and an answer that comes late',
    'Add finds nothing out, and Add again leaves only Return to Guests; the first save’s own answer comes 20 seconds after it was not confirmed, whatever is then open (no board)',
  ],
  'many-unconfirmed': [
    'The first 250 of 312, not confirmed',
    'Cancel says 62 are still to review; Add again has the save confirmed, and the 62 come next (behind board 152)',
  ],
  'many-no-retry': [
    'The first 250 of 312, and no retry',
    'Return to Guests says 62 are still to review (behind board 153)',
  ],
  'leave-many-unconfirmed': [
    'Leaving with 62 still to review',
    'What is let go is said before the buttons, and again with Return to Guests (boards 152, 156, 158, 160 to 168)',
  ],
  'leave-many-no-retry': [
    'Leaving with 62 still to review, and no retry',
    'The same question, from Return to Guests (boards 153, 157 and 159)',
  ],
  'leave-one-waiting': ['Leaving with one still to review', '251 picked (board 154)'],
  'leave-none-waiting': [
    'Leaving with nobody still to review',
    '250 picked: the question is as it was (board 155)',
  ],
  'leave-late': [
    'An answer that comes with the question open',
    'It comes after 12 seconds and changes nothing in view: Keep reviewing then goes on to the next 62, and Return to Guests says 249 were added (no board)',
  ],
  rest: [
    'The first review saved',
    'Review the next 62, straight after the count (boards 57 to 59, 76 to 78, 90 to 92 and 96 to 98)',
  ],
  'rest-all-in': [
    'The first review saved, nobody left out',
    'Only the 62 still to review (beside board 60)',
  ],
  next: ['The next 62', 'One line says which these are; the last review ends the pick (board 60)'],
  'leave-next': [
    'Leaving the next 62',
    'The ones already added stay on the guest list (boards 71 and 84 to 89)',
  ],
  'pick-501': [
    'The second review of 501 picked',
    'Rows 251 to 500, with one contact to review after this (no board)',
  ],
  'no-room': [
    'More people than the plan has room for',
    'The limit leads the review, and Add says how many to make room for (boards 61 to 63, 79, 80, 82 and 83)',
  ],
  'not-added': [
    'Add pressed with no room',
    'Nobody is added and the rows are kept (boards 64, 94 and 95)',
  ],
  'room-fits': ['The seven fit', 'No room is left after these, and Add saves (boards 65 and 81)'],
  'no-room-billing': [
    'No room, for a member who can change the plan',
    'That the plan cannot be changed in the app, said in place of Ask an owner; Add says it too (no board)',
  ],
  'no-room-raised': [
    'No room, on a limit Soirely support raised',
    '143 people, raised to 150 until 18 Dec; Add says until when too (no board)',
  ],
  'no-room-ceiling': [
    'No room at the 10,000 an event can have',
    '9,993 people on a plan with no limit, so no owner to ask; seven fit, with no line about the plan (no board)',
  ],
  'room-taken': [
    'The last place taken before Add',
    'The seven fit until Add is pressed; somebody else has added a guest, so nobody is added and the rows are kept (no board)',
  ],
  unsure: [
    'A save left without an answer',
    'Check now finds nothing yet, and Check again finds it saved (boards 66 to 68)',
  ],
  'unsure-checked': ['Checked, and still not confirmed', 'When it was last checked (board 69)'],
  'unsure-checking': [
    'Checking',
    'The answer comes after twelve seconds here, two elsewhere (beside board 69)',
  ],
  'unsure-saved': ['Found saved', 'Check now has the guests on the list, once (beside board 69)'],
  'unsure-refused': [
    'Found not saved',
    'Review again opens the rows as they were sent (beside board 69)',
  ],
  'unsure-refused-gone': ['Found not saved, its rows gone', 'Add guest starts again (board 70a)'],
  'unsure-pasted': ['A pasted list left without an answer', 'The same line (not drawn)'],
  'unsure-two': [
    'Two saves without an answer',
    'Each has its own line, the last sent first (not drawn)',
  ],
  'unsure-empty': [
    'A save without an answer, and no guests yet',
    'The line stands over the empty list (not drawn)',
  ],
  'unsure-past': [
    'Two saves whose day is up',
    'Each keeps what it was and when it was sent, with its own Dismiss (board 99)',
  ],
  'unsure-past-one': [
    'Two saves whose day is up, one dismissed',
    'The other is as it was (board 100)',
  ],
  'unsure-guest-and-list': [
    'One guest and a list, neither confirmed',
    'The guest is named, and each has a Check now of its own (board 102)',
  ],
  'unsure-guest-and-list-past': [
    'One guest and a list whose day is up',
    'The guest’s name has gone (board 103)',
  ],
  'unsure-empty-guest-and-list': [
    'One guest and a list, and no guests yet',
    'Both over the empty list, whose picture is smaller on a phone (board 104)',
  ],
  'unsure-empty-guest-and-list-past': [
    'Both whose day is up, and no guests yet',
    'Dismiss either; on a phone nothing is pressed under the tab bar (board 105)',
  ],
  'unsure-empty-past-one': [
    'One dismissed, and no guests yet',
    'The empty list is as it was once the last goes (board 106)',
  ],
  'unsure-next-day': [
    '09:26 the day after',
    'The list sent at 09:25 can no longer be checked, and the guest sent at 09:32 can (no board)',
  ],
  'unsure-day-passes': [
    'The day passes while Guests is open',
    'The list turns after eight seconds with its check still running, and the guest after twenty (no board)',
  ],
  'unsure-matching': [
    'Two lists of five, sent in the same minute',
    'Each button is read out with which of the two it is; Check now on one, and neither is (no board)',
  ],
  'unsure-matching-past': [
    'Both whose day is up',
    'Dismiss one, and the other is read out without a number (no board)',
  ],
  'unsure-past-offline': [
    'Two saves whose day is up, offline',
    'The band stands over both (no board)',
  ],
};

const isDay = (state: StateKey): state is DayKey => state in DAYS;

export const ADDING_GUESTS_BOARDS: readonly AddingGuestsBoard[] = STATE_KEYS.map((state) => {
  const [title, what] = isDay(state) ? [DAYS[state].title, DAYS[state].what] : BOARDS[state];

  return { title, what, href: stateHref(state) };
});
