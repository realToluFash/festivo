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
    'Both totals over the reply bar, which opens the filter; by reply on a phone, one table by name on an iPad (boards 1, 17 and 16). At the accessibility sizes the event’s line keeps the text size chosen, over the title (screens 11, 12 and 14)',
  ],
  [
    'scrolled',
    'Scrolled',
    'One line stays on a phone, with the section and its count; on an iPad Find a guest, the filter and the column names stay (boards 2, 27 and 43)',
  ],
  [
    'scrolledClosed',
    'Scrolled to a closed row',
    'The event’s line stays over the heading only where the first closed row, as tall as it is, is whole over the fade: at the first accessibility size on a small phone and not at the largest; turn it or change the text size and it is chosen again (screens 16 and 17, a small phone, and 15, an upright iPad)',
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
    '“nwosu” shows 3 of 1,000: the companion found is under their guest, the fold open. The cross in the field clears it (boards 4, 28, 44 and 85)',
  ],
  [
    'companion',
    'A companion found alone',
    '“adanna” finds a companion whose guest does not match: a row of their own, which opens their guest (boards 5, 29, 45 and 104)',
  ],
  [
    'filter',
    'The filter open',
    'Each line counts guests once; Held stands after its own rule (boards 6, 30 and 46)',
  ],
  [
    'filterChosen',
    'The filter open on No reply',
    'At the largest text the menu opens with the chosen filter in view (board 102, an upright iPad)',
  ],
  [
    'held',
    'Held chosen',
    'The 22 guests with a companion held, folds open: under their own reply on a phone, by name on an iPad (boards 26, 31 and 47)',
  ],
  [
    'noReply',
    'No reply, with its reminder',
    'Prepare reminder (214) opens a blank message to them in Write to guests. Clear filter shows everybody again; at the accessibility sizes the reminder has a line of its own under the count on an iPad (boards 7, 32, 48, 84 and 97). Over it, the people who have not replied, companions too; on a phone nothing under the tab bar is pressed (52 on a guest’s page)',
  ],
  [
    'noReplyPlain',
    'No reply, with no reminder to prepare',
    'For a member who cannot send in Messages the button is absent (boards 25, 33 and 49)',
  ],
  [
    'noReplySearch',
    'No reply, and a search',
    'The reminder is for the whole group, so a search hides it. Clear filter leaves the search (boards 20, 34, 50 and 105)',
  ],
  [
    'noMatch',
    'Nobody matches a search',
    'What was searched, and Clear search. At the accessibility sizes the action comes before the sentence (boards 8, 35, 51 and 83)',
  ],
  [
    'noMatchBoth',
    'Nobody matches a search and a filter',
    'Clear search in the card leaves the filter; Clear filter beside the filter leaves the search (boards 82, 86, 87, 98, 100 and 101)',
  ],
  [
    'noMatchFilter',
    'Nobody in a filter',
    'Clear filter stands in the card and nowhere else (boards 94, 95, 96 and 99)',
  ],
  ['empty', 'No guests yet', 'As Adding guests draws it (boards 9, 36 and 52)'],
  [
    'draft',
    'A draft',
    'Both totals, all 1,000 not yet invited, and Make live, which asks first and sends nothing (boards 10, 37 and 53)',
  ],
  [
    'draftAsked',
    'Make live asked',
    'The question opens at its top; at the largest text on a small iPhone it scrolls, and a word wider than its line breaks where its language breaks it (the Event overview’s board 136 is part way down, in French)',
  ],
  [
    'draftAskedEnd',
    'Make live asked, at its end',
    'Both buttons whole and the shade gone (the Event overview’s board 137, in French at the largest text)',
  ],
  [
    'draftAsked200',
    'Make live asked, at 200% on a 360 by 640 phone',
    'On a phone, in a window of that size: Make live is under the faded edge, and a press there shows the end and starts nothing (the Event overview’s board 127, in French)',
  ],
  [
    'draftAsked200End',
    'Make live asked, at 200% on a 360 by 640 phone, at its end',
    'Both buttons whole; a new press makes the event live (the Event overview’s board 132, in French)',
  ],
  [
    'day',
    'On the day',
    'Open check-in stands first. The door is not in this demo: a line beside it says so before a press, and the list stays (boards 11, 38 and 54)',
  ],
  ['offline', 'Offline', 'The app’s band, with Try again (boards 12, 39, 55, 106a, 106b and 106c)'],
  [
    'offlineEarlier',
    'Offline, read the day before',
    'The band says the day too, on two lines beside Try again (board 106)',
  ],
  [
    'offlineNoMatch',
    'Offline, and nobody matches a search',
    'On a phone the band stays while Clear search fits whole under it, and goes first in the page where it does not (no board)',
  ],
  [
    'offlineEmpty',
    'Offline, and no guests yet',
    'On a phone the band goes by Add guest in the same way (no board)',
  ],
  [
    'offlineEmptyView',
    'Offline, and no guests yet, for a member who can view',
    'There is no Add guest, so on a phone the band goes by the whole message (no board)',
  ],
  [
    'remindOffline',
    'A reminder prepared offline',
    'Prepare reminder opens New message, whose To has the time of its count. On an iPad Try again counts again: 213, as one guest has replied by then (boards 91, 92 and 93)',
  ],
  [
    'remindReturns',
    'The connection comes back',
    'Prepare reminder, then wait five seconds: the count becomes 213 by itself, the time and the line under To go, and what is written stays (no board)',
  ],
  [
    'remindFails',
    'The guests are not read again',
    'Prepare reminder, then Try again on an iPad: the first try fails and the count keeps its time; the next one reads them (no board)',
  ],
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
    'guestFiltered',
    'An open guest a filter leaves out',
    'On an iPad on its side the page stays, marked Not in results, and no row is lit (board 88)',
  ],
  [
    'guestSearched',
    'An open guest a search leaves out',
    'The page stays, marked. Clear the search and their row is lit again (boards 89 and 103)',
  ],
  [
    'guestNobody',
    'An open guest, and a search nobody matches',
    'Clear search is in the list’s card, and the page stays (board 90)',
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

const TRANSLATED: readonly StateKey[] = [
  'noMatchBoth',
  'guestSearched',
  'offline',
  'offlineEarlier',
  'offlineNoMatch',
  'offlineEmpty',
  'offlineEmptyView',
  'remindOffline',
  'draftAsked',
  'draftAskedEnd',
  'draftAsked200',
  'draftAsked200End',
];
const LANGUAGES = [
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['pt', 'Portuguese'],
] as const;

export const GUEST_LIST_BOARDS: readonly GuestListBoard[] = [
  ...BOARDS.map(([state, title, what]) => ({ title, what, href: stateHref(state) })),
  ...LANGUAGES.flatMap(([words, language]) =>
    BOARDS.filter(([state]) => TRANSLATED.includes(state)).map(([state, title, what]) => ({
      title: `${title} · ${language}`,
      what,
      href: `${stateHref(state)}&words=${words}`,
    })),
  ),
];
