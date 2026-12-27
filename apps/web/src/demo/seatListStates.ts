export const LIST_GROUP = 'Seat from a list (sc-214481)';

/** The frames that are Seating itself: the way in, and the result. */
export const LIST_SEATING_STATES = {
  fromListEntry: 'Seat from a list, under Auto-seat by group',
  fromListAllSeated: 'The way in, everyone seated',
  fromListNoTables: 'No table on the plan: no way in',
  fromListReadOnly: 'Without seating.manage: no way in',
  fromListSeated: 'Seated 13 guests at 4 tables, with Undo',
  fromListUndone: 'Undone',
  fromListUndoneSome: 'Undone, with some people staying',
  fromListExampleSeated: 'The worked example: 4 guests seated, 2 lines left out',
  fromListHeadingOutSeated: 'A heading left out: 3 lines left out, not 4',
} as const;

export type ListSeatingState = keyof typeof LIST_SEATING_STATES;

export const LIST_SEATING_KEYS = Object.keys(LIST_SEATING_STATES) as ListSeatingState[];

export function isListSeatingState(state: string | null): state is ListSeatingState {
  return state != null && Object.hasOwn(LIST_SEATING_STATES, state);
}

/** The frames on the list's own page. */
export const LIST_STATE_NAMES = {
  box: 'The box, empty',
  filled: 'The box, filled',
  nothing: 'Nothing to read',
  tooMany: 'Over 1,000 people',
  columns: 'More than two columns',
  back: 'Text back after Back',
  all: 'All seven kinds in one list',
  nobody: 'A name nobody has',
  shared: 'A name two people share',
  twice: 'A person at two tables',
  heading: 'A heading that matches no table',
  same: 'Two tables with the same name',
  before: 'People written before any heading',
  over: 'More people than chairs',
  header: 'A column heading row',
  settled: 'Settled lines stay where they are',
  moves: 'Moves, already there, Not coming',
  broken: 'A split party, and notes and needs broken',
  brokenNoNeeds: 'The same list, without permission to see access needs',
  sharedTables: 'Tables shared with guests, and an open Auto-seat proposal',
  blocked: 'Seat blocked, with how many are left',
  ready: 'Seat ready: 148 guests',
  nobodyToSeat: 'Nobody to seat',
  saving: 'Saving',
  changed: 'The plan changed meanwhile',
  failed: 'The save failed',
  closing: 'Closing with choices made',
  example: 'The worked example: two empty tables of 8',
  exampleCheck: 'The worked example: three things to look at',
  exampleSettled: 'The worked example settled: Seat 4 guests',
  headingOut: '“Mesa 5” left out: 3 lines, not 4',
  frBox: 'French stand-in, the box',
  frCheck: 'French stand-in, the check',
} as const;

export type ListState = keyof typeof LIST_STATE_NAMES;

export const LIST_STATES = Object.keys(LIST_STATE_NAMES) as ListState[];

export function isListState(state: string | null): state is ListState {
  return state != null && Object.hasOwn(LIST_STATE_NAMES, state);
}
