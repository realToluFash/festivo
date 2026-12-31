import { STATE_KEYS, type StateKey } from './scanCodeStates.ts';

const SAYS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  ready: [
    'Ready',
    'The camera is a stand-in, and so are the connection and the server: the dashed control hands over the next code, loses the connection or brings it back',
  ],
  guest: ['A guest', 'And the person they bring; each has a press of their own'],
  arrived: ['Marked arrived', 'Undo arrival on a line of its own'],
  already: ['Already arrived', 'The saved time and name; nothing new was recorded'],
  unknown: ['Not on the list', 'Search by name, or scan the next code'],
  offline: ['Offline', 'Marked while it waits to sync; then back online, recorded'],
  'offline-ready': ['Offline, ready for the next code', 'What waits is counted'],
  'camera-refused': ['The camera is refused', 'The device’s settings, or Search by name'],
  'no-list': ['No list on the device', 'It opens by itself once the list is here'],
  opening: ['Opening', 'Starting camera…'],
  party: ['A longer party', 'One of them still held; the party scrolls in its card'],
  'not-coming': ['A guest who said no', 'The reply and its date, and Check in all the same'],
  recorded: ['Back online: recorded', 'Undo arrival has not moved'],
  'offline-first': ['Offline, then another device was first', 'Hold Undo arrival, or press late'],
  first: ['Back online: another device was first', 'The saved time and name, and no Undo'],
  'offline-party': ['Offline, the next party open', 'Then back online, and a guest was erased'],
  'erased-party': ['A guest was erased, a party open', 'The notice keeps its own place'],
  erased: ['A guest was erased, no result open', 'The camera goes on reading'],
  'got-it': ['After Got it', 'Nothing takes its place'],
  'offline-closed': [
    'Offline, then not recorded',
    'The count is corrected with it. Scan the next code first and it stays offline: the notice for that is not built',
  ],
  'not-recorded': ['Back online: arrival not recorded', 'Why, and whom to ask'],
  ended: ['Access ended', 'The arrivals never confirmed, and one way out'],
};

export const SCAN_CODE_BOARDS = STATE_KEYS.map((state) => {
  const [title, what] = SAYS[state];

  return { state, title, what, href: `/demo/scan-code?state=${state}` as const };
});
