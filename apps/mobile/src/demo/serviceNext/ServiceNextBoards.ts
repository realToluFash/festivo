import { STATE_KEYS, type StateKey } from './nextStates.ts';

const SAYS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  start: [
    'A tray to start',
    'The evening runs: every press works, and the two minutes of Undo pass. The dashed control is the kitchen, the floor lead and the connection',
  ],
  'in-hand': [
    'The tray in hand',
    'On, Not on, Bring after, Take off; the stop folds once all is settled',
  ],
  failed: ['A failed check', 'What is left first, and why'],
  settled: ['Every dish settled', 'The stop folded, its allergy and its To follow in sight'],
  checked: ['Checked', 'Take to the table'],
  'on-its-way': ['On its way', 'Tray set down, then the plates can be ticked'],
  down: ['At the table', 'A flagged guest is ticked by name; All served says whom it marks'],
  'one-served': ['One served', 'The counts over All served'],
  paused: ['Paused at the table', 'Carry on exactly where All served was'],
  'paused-on-its-way': ['Paused on its way', 'Carry on where Tray set down was'],
  'paused-filling': ['Paused while it is filled', 'Nothing can be marked'],
  'last-plate': ['The tray’s last plate', 'Tick it: Still waiting takes the tray’s place'],
  after: [
    'After the last tick',
    'Undo for two minutes, and the water request under the list’s edge',
  ],
  'undo-ends': [
    'Ten seconds before the Undo line goes',
    'Hold Undo, or press in its place as it goes',
  ],
  'undo-gone': ['The Undo line has gone', 'Nothing has moved'],
  ready: ['The plantain is ready', 'A plate owed comes first'],
  ask: ['An ask at a table', 'One tap records an answer'],
  'ask-alone': [
    'An ask, with no tray in hand',
    'On an iPad upright it opens in place, in two columns.',
  ],
  'lead-chose': [
    'The floor lead chose first',
    'The card keeps its height and says what the guest gets',
  ],
  'lead-chose-without': [
    'The floor lead chose to serve without',
    'The card says so, and nobody’s answers move',
  ],
  'last-answer': ['The last guest, chosen for', 'Answer: the notice is at the head of Next'],
  'last-answer-late': [
    'A late answer for the last guest',
    'The notice stays until another ask is opened',
  ],
  'last-answer-another': [
    'The last guest, with another question open',
    'Answer: Table 12 is asked about in the list, and opens only when pressed',
  ],
  'run-out': ['A dish on the tray runs out', 'Its whole row marks it Not on'],
  landed: ['A replacement for a plate on the tray', 'New, instead of'],
  'run-out-offline': ['Steps on a run-out dish, offline', 'Counted until they send'],
  available: ['A dish is available again', 'Said at the head of Next'],
  offline: ['No connection', 'Steps wait to send; a start does not'],
  'offline-at-the-table': ['No connection at the table', 'A flagged guest cannot be ticked'],
  nothing: ['Nothing to serve', 'Who waits on the kitchen, and the rest of the evening'],
  requests: ['Three requests', 'One to decline, one taken, one somebody else took first'],
  'request-taken': ['A request somebody else takes', 'Press I’ll do it'],
  'long-request': ['A long request', 'Every line stays with its two buttons'],
  'eight-plates': ['Eight plates', 'Seven by All served, one by name'],
  'eight-plates-paused': ['Eight plates, paused', ''],
  'long-name': ['A long name', 'It wraps, and nothing is cut'],
  held: ['Held: a choice is waited for', 'On no tray until the floor lead has it'],
  given: ['A tray given to you', 'It comes after the one in hand'],
  'not-yours': ['Somebody else has the tray', 'Next shows the next one'],
  moved: ['The floor lead changed your queue', 'Which table is next'],
  'no-section': ['On no section yet', ''],
  opening: ['Opening', 'The title at once, the work in outline'],
  'did-not-load': ['It did not load', 'Try again'],
  'no-access': ['No access to the floor', ''],
};

export const WAITER_NEXT_BOARDS = STATE_KEYS.map((state) => {
  const [title, what] = SAYS[state];

  return { state, title, what, href: `/demo/service-next?state=${state}` as const };
});
