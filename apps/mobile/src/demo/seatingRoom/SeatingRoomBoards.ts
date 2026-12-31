import { STATE_KEYS, type StateKey, boardOf, stateHref } from './seatingRoomStates.ts';

export interface SeatingRoomBoard {
  title: string;
  what: string;
  href: string;
}

const BOARDS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  'no-plan': ['No plan yet', 'Start the plan opens the form'],
  start: ['Start the plan', 'Type a size or choose a preset, then Start'],
  'start-errors': ['A size that cannot be', 'An empty width, and a length past the longest room'],
  presets: ['Room size presets, open', 'Three sizes with nothing ticked; each fills both fields'],
  'preset-chosen': ['A preset chosen', 'Restaurant over a size that was typed'],
  'presets-in-feet': ['The presets in feet and inches', 'As the organisation measures'],
  'size-edited': ['A dimension edited after a preset', 'The size typed is the one that is kept'],
  'preset-in-feet': ['A preset chosen, in feet and inches', 'Restaurant'],
  'start-offline': [
    'The connection drops in Start the plan',
    'What was typed stays, Start waits; the connection is back after 20 seconds',
  ],
  'start-failed': ['The plan was not started', 'What was typed stays, and Start tries again'],
  'view-no-plan': ['For a member who can view, no plan', 'Why there is no button'],
  empty: ['The plan, empty', 'Add table'],
  add: ['Add table', 'Four shapes, each with its size and seats; a press adds one'],
  added: ['Three tables added', 'The new one is announced'],
  'no-fit': ['A table that does not fit', 'A small room, with one table already in it'],
  'table-failed': ['The table was not saved', 'Try again sends the same one, so it is added once'],
  'colleague-first': [
    'A colleague started first',
    'Their plan opens in place of the one that was typed',
  ],
  picked: [
    'A guest picked',
    'Cancel, or go down to a table; one mostly under the fade over the prompt takes no press',
  ],
  plan: ['The plan', 'The event over the title, and the tables under it'],
  'seat-here': ['Seat here', 'Tables with room take a press; full ones fade'],
  seated: ['Seated, with Undo', 'Undo puts the guest back without a seat'],
  seats: ['Seats, the guest in their chair', 'The chair is marked; Undo is over the sheet'],
  view: ['For a member who can view', 'Seats opens, and nothing changes'],
  offline: ['Offline', 'The plan as last loaded; pull the page down to reconnect'],
  needs: ['Access needs, each with its person', 'For a member who may see both'],
  'needs-away': [
    'The needs out of sight while a table is chosen',
    'Show needs stands beside Cancel; scroll back up and it goes',
  ],
  'needs-shown': ['Show needs', 'Close goes back to the same place in the List'],
  'party-short': ['A party, and a table one seat short', 'Seat just the guest, or another table'],
  'party-seated': ['The party seated together', 'Both chairs, and one Undo'],
  'empty-chair': ['Seats, an empty chair', 'Seat a guest starts from the chair'],
  'last-chair': ['A chair picked, then a guest', 'The last free seat says so'],
  swap: ['A swap, asked first', 'Both people and both chairs before anything moves'],
  swapped: ['After the swap', 'One Undo puts both back'],
  'taken-first': ['A seat somebody took first', 'The guest stays picked'],
  found: ['Finding a guest who is seated', 'Show seat opens their table'],
  'show-seat': ['Show seat', 'Their chair is marked'],
  'everyone-seated': ['Everyone seated', 'And who has yet to answer'],
  'needs-hidden': ['The same pick without both permissions', 'The needs are not shown'],
  'needs-hidden-tables': [
    'Down the List without both permissions',
    'Cancel alone, and the filters whole',
  ],
  'size-words': ['A size that is not a number', 'What to type instead'],
  'size-range': ['A size out of range, in feet', 'Both limits can be typed as they are shown'],
  'start-keyboard': ['Start the plan, the keyboard open', 'The first field to fix takes the focus'],
  'presets-closed': ['The presets closed again', 'What was typed stays'],
  'full-room': ['A room with no free spot', 'The smallest preset holds four round tables'],
  'add-offline': [
    'Add table, the connection gone',
    'The shapes wait; the connection is back after 20 seconds',
  ],
  'nobody-coming': [
    'A search, nobody who is coming',
    'Include Not sure yet and No reply turns the switch on',
  ],
  'unsure-included': ['Not sure yet and No reply included', 'A quick second tap opens nobody'],
  nobody: ['A search that finds nobody at all', 'The search can be cleared'],
  'nobody-coming-keyboard': [
    'Nobody who is coming, the keyboard open',
    'For a small phone: the edge of the switch under the bar takes no press',
  ],
  'no-reply-included': ['Somebody who has not replied, found', 'The row says No reply'],
  both: ['A search, seated and not seated', 'Two groups, each with its count'],
  'seat-lost': [
    'The found guest has no seat now',
    'A colleague moved them; they are under Not seated yet',
  ],
  'show-filtered': [
    'Show seat past the list’s filter',
    'Their table opens whichever tab is chosen',
  ],
  back: ['Back from Show seat', 'The search and the tab are as they were'],
  'view-search': ['A search, for a member who can view', 'Show seat, and no pick'],
  'view-nobody-coming': [
    'Nobody who is coming, for a member who can view',
    'The search can include the others, and no row is pressed',
  ],
  'chair-picked': ['A chair picked, not the last one', 'Then a guest'],
  'party-chairs': ['Seats after a party', 'Both chairs are marked'],
  unusable: ['Seats, an unusable chair', 'It takes nobody until it is usable again'],
  apart: ['A party seated, not side by side', 'The line says so, and the chairs are marked'],
  'seat-failed': ['A seat that was not saved', 'Who and where, with Try again and Cancel'],
  'pick-cleared': [
    'A chair taken while offline',
    'The pick is let go, and the table opens with who is there now',
  ],
  undone: ['The swap undone', 'Both are back in their own chairs'],
  'undo-late': [
    'A swap that a colleague has changed since',
    'Press Undo within ten seconds, and it is refused',
  ],
  'undo-refused': ['Undo refused', 'Review seats shows where both are now'],
  'current-seats': ['Current seats', 'Both people of the change, each with Show seat'],
  'current-shown': ['Show seat, from Current seats', 'Their table, with the chair marked'],
  'current-removed': ['Current seats, one of them removed', 'No longer on the guest list'],
  'current-unseated': ['Current seats, one without a seat', 'Only the other has Show seat'],
  'current-moved': [
    'Current seats, one of them moved again',
    'Show seat goes to the chair they are in by now',
  ],
  'space-seats': ['A wheelchair space in Seats', 'Made on an iPad; the table still has ten seats'],
  loading: ['Loading', 'It stays here, to be looked at'],
  'not-loaded': ['Could not load', 'Try again loads the plan'],
  'undone-other': ['The swap undone, the other table', 'Table 5'],
  'undo-refused-other': ['Undo refused, the other table', 'Table 5'],
  'view-empty': ['No tables yet, for a member who can view', 'The heading alone'],
  'chair-failed': [
    'A chair chosen first, not saved',
    'The answer was lost on its way; Try again seats the guest once',
  ],
  'guest-gone': [
    'A guest removed while offline',
    'The pick is let go, and the bar says who is no longer on the guest list',
  ],
  'row-and-seat': [
    'A row and a single seat',
    'From a plan made on an iPad: in the picture, the search and the List',
  ],
  'here-now': [
    'Here now, as Seating opens',
    'Seven people let in without a seat, over the folded Without a seat',
  ],
  'here-now-open': [
    'Here now, Without a seat open',
    'Its search and groups leave Here now as it is',
  ],
  'here-now-walk-in': [
    'Here now, one walk-in',
    'Everyone who is coming has a seat, so the list under it says so',
  ],
  'here-now-picked': [
    'Here now, a party picked',
    'Both who are here are marked; seat them together',
  ],
  'here-now-needs': ['Here now, access needs', 'Each need with its person, under the picked row'],
  'here-now-short': [
    'Here now, a table one seat short',
    'Seat just the one who was pressed, or not',
  ],
  'here-now-seated': ['Here now, one seated', 'Undo puts them back in their place in the group'],
  'here-now-first': [
    'Here now, the first arrival',
    'Nobody is there at first; after five seconds the door lets a walk-in in',
  ],
  'here-now-arrives': [
    'Here now, an arrival while a party is picked',
    'After five seconds somebody joins the end, and the pick stays',
  ],
  'here-now-last': [
    'Here now, the last one seated elsewhere',
    'After five seconds a colleague seats the walk-in, and the group goes',
  ],
  'here-now-taken': ['Here now, the chair just taken', 'The guest stays picked'],
  'here-now-has-seat': ['Here now, seated by somebody else first', 'The row and the pick go'],
  'here-now-not-coming': [
    'Here now, the arrival undone',
    'They had replied Not coming, so they can no longer be seated',
  ],
  'here-now-offline': ['Here now, offline', 'The rows stay to be read, and take no press'],
  'here-now-view': ['Here now, for a member who can view', 'The group is not shown'],
  'crowd-500': ['500 guests', '51 tables'],
  'crowd-1000': ['1,000 guests', '101 tables'],
};

const SHORT: Record<string, string> = {
  SeatingPhone: 'phone',
  SeatingMore: 'after the reviews',
  SeatingRefinedPhone: 'refined phone',
  SeatingOpenPoints: 'open points',
  SeatingOpenPointsMore: 'open points',
  SeatingEmptySearch: 'empty search',
  HereNow: 'Here now',
  'HereNow-States': 'Here now, states',
};

function drawnAs(state: StateKey): string {
  const board = boardOf(state);

  return board == null ? 'no board' : `${SHORT[board[0]] ?? board[0]} ${board[1]}`;
}

export const SEATING_ROOM_BOARDS: readonly SeatingRoomBoard[] = STATE_KEYS.map((state) => ({
  title: BOARDS[state][0],
  what: `${BOARDS[state][1]} (${drawnAs(state)})`,
  href: stateHref(state),
}));
