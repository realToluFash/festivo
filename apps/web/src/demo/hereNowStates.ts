/** sc-221637's states of the web demo's Seating, each its own `?state=`. */
export const HERE_STATES = {
  hereNow: 'Here now: Seating opens on Seat, seven people over Without a seat',
  hereWalkIn: 'One walk-in; everyone who is coming has a seat',
  herePicked: 'A party picked: both who are here are marked',
  hereNeeds: 'Access needs, under the picked row',
  hereShort: 'A table one seat short: seat just the one pressed',
  hereSeated: 'One seated, with Undo',
  hereArrives: 'After five seconds somebody joins the end; the pick stays',
  hereFirst: 'After five seconds the first arrival; Seating stays on Arrange',
  hereTablesFirst: 'The first arrival while in Tables; Tables stays open',
  hereLast: 'After five seconds a colleague seats the last person; Seat stays open',
  hereListLast: 'The last person seated elsewhere while in List',
  hereTaken: 'The chair just taken: the guest stays picked',
  hereHasSeat: 'Seated by somebody else first: the row and the pick go',
  hereNotComing: 'The arrival undone, the reply Not coming: no seat',
  hereOffline: 'Offline: the rows stay to be read, and nobody can be seated',
  hereView: 'Without seating.manage: the group is not shown',
  hereFocus: 'Keyboard focus on the first row',
  hereEs: 'The heading and times in Spanish',
  hereFr: 'The heading and times in French',
  herePt: 'The heading and times in Portuguese',
} as const;

export type HereState = keyof typeof HERE_STATES;

export const HERE_KEYS = Object.keys(HERE_STATES) as HereState[];

export const HERE_GROUP = 'Here now (sc-221637)';

export function isHereState(state: string | null): state is HereState {
  return state != null && Object.hasOwn(HERE_STATES, state);
}
