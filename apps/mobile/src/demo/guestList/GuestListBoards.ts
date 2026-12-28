import { type StateKey, stateHref } from './guestListRules.ts';

export interface GuestListBoard {
  title: string;
  what: string;
  href: string;
}

const BOARDS: readonly (readonly [StateKey, string, string])[] = [
  [
    'top',
    'The top of the list',
    'Both totals over the reply bar, which opens the filter; by reply on a phone, one table by name on an iPad (boards 1, 17 and 16)',
  ],
  [
    'scrolled',
    'Scrolled',
    'One line stays on a phone, with the section and its count; on an iPad Find a guest, the filter and the column names stay (boards 2, 27 and 43)',
  ],
  ['end', 'The end of the list', 'The last guest clears the tab bar (board 3, a phone)'],
  [
    'between',
    'Between two groups',
    'The line that stays keeps Coming until Not sure yet takes over (board 21, a phone)',
  ],
  [
    'found',
    'A search that finds a companion',
    '“nwosu” shows 3 of 1,000: the companion found is under their guest, the fold open (boards 4, 28 and 44)',
  ],
  [
    'companion',
    'A companion found alone',
    '“adanna” finds a companion whose guest does not match: a row of their own, which opens their guest (boards 5, 29 and 45)',
  ],
  [
    'filter',
    'The filter open',
    'Each line counts guests once; Held stands after its own rule (boards 6, 30 and 46)',
  ],
  [
    'held',
    'Held chosen',
    'The 22 guests with a companion held, folds open: under their own reply on a phone, by name on an iPad (boards 26, 31 and 47)',
  ],
  [
    'noReply',
    'No reply, with its reminder',
    'Prepare reminder (214) opens a blank message to them in Write to guests; what is written is kept as a draft (boards 7, 32 and 48)',
  ],
  [
    'noReplyPlain',
    'No reply, with no reminder to prepare',
    'For a member who cannot send in Messages the button is absent (boards 25, 33 and 49)',
  ],
  [
    'noReplySearch',
    'No reply, and a search',
    'The reminder is for the whole group, so a search hides it (boards 20, 34 and 50)',
  ],
  [
    'noMatch',
    'Nobody matches',
    'The app’s words and Clear, which undoes the search and the filter (boards 8, 35 and 51)',
  ],
  ['empty', 'No guests yet', 'As Adding guests draws it (boards 9, 36 and 52)'],
  [
    'draft',
    'A draft',
    'Both totals, all 1,000 not yet invited, and Make live, which asks first and sends nothing (boards 10, 37 and 53)',
  ],
  ['day', 'On the day', 'Open check-in stands first (boards 11, 38 and 54)'],
  ['offline', 'Offline', 'The app’s band, with Try again (boards 12, 39 and 55)'],
  [
    'loading',
    'Loading',
    'The title stays, with shapes where the list will be; pull down to have it answer (as the app does, no board)',
  ],
  [
    'refreshing',
    'Refreshing',
    'The list stands while it is read again. Pull down on any list for the whole of it (as the app does, no board)',
  ],
  [
    'readFailed',
    'The guests did not load',
    'The app’s words and Try again, which loads them (as the app does, no board)',
  ],
  [
    'changedFailed',
    'What changed did not load',
    'Changed since you looked failed when it was chosen: the list stays, and Try again reads only that, then shows Changed since you looked with the search kept (no board)',
  ],
  [
    'changedFailedTwice',
    'What changed fails again',
    'The first Try again fails too: the words come back, and the search, the filter and the list stay (no board)',
  ],
  [
    'view',
    'For a member who can view',
    'No +, no Add guest, no Needs column and plain folds (boards 13, 40 and 56)',
  ],
  [
    'large',
    'Larger text',
    'Text at about 135%: rows grow and nothing is cut (boards 14, 41 and 57)',
  ],
  [
    'largeLater',
    'Larger text, further down',
    'The heading on the line that stays takes a line of its own, the controls under it (board 60, a phone)',
  ],
  [
    'guest',
    'A guest open',
    'Beside the list on an iPad on its side, over it otherwise; the way back returns to the same place (boards 15, 18 and 58)',
  ],
  [
    'fromCompanion',
    'Opened from a companion',
    'Their guest’s page, with the companion marked (boards 22, 42 and 59)',
  ],
  [
    'allInvited',
    'Nobody left to invite',
    'The top line leaves the figure out at zero, seen and aloud (no board)',
  ],
  [
    'sameName',
    'Two guests of one name',
    'Each opens their own page, and the way back returns to that guest (no board)',
  ],
];

export const GUEST_LIST_BOARDS: readonly GuestListBoard[] = BOARDS.map(([state, title, what]) => ({
  title,
  what,
  href: stateHref(state),
}));
