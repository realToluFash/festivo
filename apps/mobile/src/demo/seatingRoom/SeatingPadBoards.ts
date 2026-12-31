import { PAD_KEYS, type PadKey, padBoardOf } from './seatingPadStates.ts';
import type { SeatingRoomBoard } from './SeatingRoomBoards.ts';
import { stateHref } from './seatingRoomStates.ts';

const BOARDS: Readonly<Record<PadKey, readonly [title: string, what: string]>> = {
  room: ['The room', 'Tap a table, move it, or pinch to zoom'],
  table: ['A table chosen', 'Its actions beside it, and handles to size it and turn it'],
  'table-small': ['A table chosen at 50%', 'Numbers alone in the rings; its popover has the count'],
  add: ['Add', 'A shape, then the floor'],
  key: ['Key', 'What each chair’s mark means, with how many'],
  'taken-chair': ['Seat, a chair somebody has', 'Unseat, Move to… and Swap'],
  dragging: [
    'A guest carried over the room',
    'A finger takes them from there; let go to seat them',
  ],
  picked: ['A guest picked', 'Tables with room take a tap; full ones fade'],
  settings: ['Room settings', 'With the presets open'],
  'settings-refused': ['Room settings, a room too small', 'How many things would be outside it'],
  'no-plan': ['No plan yet', 'Start the plan opens the form'],
  tables: ['Tables', 'A card each, one of them chosen, with its actions'],
  'list-opened': ['List, a table opened', 'Its seats, in order'],
  'list-chosen': ['List, a table chosen', 'Its actions under the row'],
  filter: ['Filter', 'What to show, and one section'],
  'delete-ask': ['Delete a table, asked first', 'Who goes back to Without a seat, and no Undo'],
  deleted: ['After the delete', 'The room, with one table fewer'],
  needs: ['Access needs, each with its person', 'For a member who may see both'],
  'party-short': ['A party, and a table one seat short', 'Seat just the guest, or another table'],
  'party-seated': ['The party seated together', 'Both chairs, and one Undo'],
  'empty-chair': ['Seat, an empty chair', 'Seat a guest starts from the chair'],
  'last-chair': ['A chair chosen, then a guest', 'The last free seat says so'],
  swap: ['A swap, asked first', 'Both people and both chairs before anything moves'],
  swapped: ['After the swap', 'One Undo puts both back'],
  'taken-first': ['A seat somebody took first', 'The guest stays picked'],
  found: ['Finding a guest who is seated', 'Show seat goes to their chair'],
  'show-seat': ['Show seat', 'Their chair is ringed'],
  'everyone-seated': ['Everyone seated', 'How many seats are taken, held and free'],
  'needs-hidden': ['The same pick without both permissions', 'The needs are not shown'],
  landmarks: ['Landmarks near tables', 'Each name keeps clear of the tables'],
  'dragging-chair': ['A guest carried over a chair', 'The chair under the name is ringed'],
  'list-end': ['List, scrolled to its end', 'The last table opened'],
  'nobody-coming': [
    'A search, nobody who is coming',
    'Include Not sure yet and No reply turns the switch on',
  ],
  'nobody-coming-keyboard': [
    'Nobody who is coming, the keyboard open',
    'On its side: the answer stands over the keys, and a row of the sidebar they cut takes no press',
  ],
  'unsure-included': ['Not sure yet and No reply included', 'A quick second tap opens nobody'],
  nobody: ['A search that finds nobody at all', 'The search can be cleared'],
  'no-reply-included': ['Somebody who has not replied, found', 'The row says No reply'],
  both: ['A search, seated and not seated', 'Two groups, each with its count'],
  'seat-lost': [
    'The found guest has no seat now',
    'A colleague moved them; they are under Not seated yet',
  ],
  'room-filtered': ['The room, one section shown', 'The other tables fade'],
  'show-filtered': [
    'Show seat past the filter',
    'The filter stays on, and their table does not fade',
  ],
  'chair-picked': ['A chair chosen, not the last one', 'Then a guest'],
  'chair-seated': ['After that guest is seated', 'The chair is ringed'],
  'held-chair': ['A chair held for a companion', 'It says the chair is held, and names nobody'],
  unusable: ['An unusable chair', 'It takes nobody until it is usable again'],
  apart: ['A party seated, not side by side', 'The line says so, and the chairs are ringed'],
  undone: ['The swap undone', 'Both are back in their own chairs'],
  'undo-late': [
    'A swap that a colleague has changed since',
    'Press Undo within ten seconds, and it is refused',
  ],
  'undo-refused': ['Undo refused', 'Review seats shows where both are now'],
  'current-seats': ['Current seats', 'Both people of the change, each with Show seat'],
  'current-shown': ['Show seat, from Current seats', 'Their chair is ringed'],
  'current-removed': ['Current seats, one of them removed', 'No longer on the guest list'],
  'current-unseated': ['Current seats, one without a seat', 'Only the other has Show seat'],
  'current-moved': [
    'Current seats, one of them moved again',
    'Show seat goes to the chair they are in by now',
  ],
  'space-made': ['A wheelchair space, made', 'Put a chair back is in the same menu'],
  'space-room': ['The wheelchair space in the room', 'The same seat; the table still has ten'],
  'seat-failed': ['A seat that was not saved', 'Who and where, with Try again and Cancel'],
  'pick-cleared': [
    'A chair taken while offline',
    'The pick is let go, and the room shows who is there now',
  ],
  view: ['For a member who can view', 'Nothing moves, and nobody is seated'],
  'view-nobody-coming': [
    'Nobody who is coming, for a member who can view',
    'The search can include the others, and no row is pressed',
  ],
  'view-seat': ['Show seat, for a member who can view', 'And no pick'],
  offline: ['Offline', 'The plan as last loaded'],
  empty: ['The plan, empty', 'Add is in the bar above'],
  loading: ['Loading', 'It stays here, to be looked at'],
  'not-loaded': ['Could not load', 'Try again loads the plan'],
  start: ['Start the plan', 'Type a size or choose a preset, then Start'],
  presets: ['Room size presets, open', 'Three sizes with nothing ticked; each fills both fields'],
  'presets-closed': ['The presets closed again', 'What was typed stays'],
  'preset-chosen': ['A preset chosen', 'Banquet hall'],
  'size-edited': ['A dimension edited after a preset', 'The size typed is the one that is kept'],
  'settings-in-feet': ['Room settings in feet and inches', 'As the organisation measures'],
  'row-and-seat': ['A row and a single seat', 'In the room, Tables, List and the search'],
  'everyone-undecided': ['Everyone seated, those still to answer', 'The switch over the guests'],
  'here-now-tables-first': [
    'Here now, the first arrival while in Tables',
    'After five seconds a walk-in is let in; Tables stays open, and Room then has Here now',
  ],
  'here-now-list-last': [
    'Here now, the last one seated while in List',
    'After five seconds a colleague seats the walk-in; List stays open, and Room has no group',
  ],
  'crowd-500': ['500 guests', '51 tables'],
  'crowd-1000': ['1,000 guests', '101 tables'],
};

const SHORT: Record<string, string> = {
  Seating: 'iPad',
  SeatingMore: 'after the reviews',
  SeatingRefined: 'refined',
  SeatingRefinedPlan: 'refined plan',
  SeatingOpenPoints: 'open points',
  SeatingOpenPointsMore: 'open points',
  SeatingEmptySearch: 'empty search',
};

function drawnAs(state: PadKey): string {
  const board = padBoardOf(state);

  return board == null ? 'no board' : `${SHORT[board[0]] ?? board[0]} ${board[1]}`;
}

export const SEATING_PAD_BOARDS: readonly SeatingRoomBoard[] = PAD_KEYS.map((state) => ({
  title: BOARDS[state][0],
  what: `${BOARDS[state][1]} (${drawnAs(state)})`,
  href: stateHref(state),
}));
