import { STATE_KEYS, type StateKey } from './partStates.ts';

const SAYS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  page: ['About this event', 'Open each part, change it, save it and open it again'],
  name: ['Event name', 'Changed, and Save ready'],
  type: ['Type', 'A search, and the one it has ticked'],
  dates: ['Dates', 'Save rests until something differs'],
  zone: ['Time zone', 'The whole list, open at the one chosen'],
  lagos: ['Lagos and naira', 'The page: Currency is Nigerian Naira (NGN)'],
  'dates-lagos': ['Dates in Lagos', 'Lagos (UTC+01:00), and Times in Lagos'],
  'zone-lagos': ['Dates in Lagos · Time zone', 'Lagos ticked, as the field has it'],
  'dates-aden-start': ['Dates in Aden · start time', 'The clock’s title: Times in Aden'],
  'dates-unlisted': ['Dates in a zone with no name', 'Rio Gallegos, and Times in Rio Gallegos'],
  'dates-new-york': [
    'Dates in New York in March',
    'UTC-04:00 on 20 March 2027; choose 20 January for UTC-05:00',
  ],
  'zone-new-york': ['New York in March · Time zone', 'Every row as it is at that start'],
  'dates-new-york-clocks': [
    'Dates as New York’s clocks change',
    '01:30 to 03:30, at the start’s UTC-05:00',
  ],
  'dates-moved': ['The start moved a day', 'The end moves with it, and says so'],
  'dates-end-wrong': ['The end before the start', 'Refused under Ends'],
  'dates-clocks-forward': ['01:30 as the clocks go forward', 'The box takes 02:30'],
  'dates-clocks-back': ['01:30 as the clocks go back', 'The first is kept, and nothing is said'],
  'replies-sooner': ['A start that closes replies sooner', 'Asked before it is saved'],
  'reply-by': ['Reply by', 'The date, and what guests read'],
  'reply-by-sooner': ['Reply by, sooner', 'Asked before it is saved'],
  'reply-by-now': ['Reply by, before today', 'Asked before it is saved'],
  'reply-by-saved': ['Reply by, saved', 'Said under the page’s name until it is left'],
  venue: ['Venue', 'Its name, address and arrival note'],
  'venue-suggestions': ['Addresses', 'As the address is typed'],
  'venue-zone': ['A venue in another time zone', 'Use its zone, or keep the event’s'],
  'venue-down': ['No address lookup', 'Any address can still be typed'],
  hosts: ['Hosted by', 'Add, move and remove'],
  'hosts-removed': ['A host removed', 'Undo, by name'],
  'hosts-refused': ['A host with no name', 'Refused at its field'],
  'hosts-six': ['Six hosts', 'As many as an event has'],
  'hosts-last': ['A live event’s last host', 'Renamed, and never removed'],
  'hosts-none': ['No host yet', 'On a draft'],
  currency: ['Currency', 'The saved one leads'],
  'currency-lagos': ['Currency, naira', 'Nigerian Naira (NGN) leads, the code once'],
  'currency-unnamed': ['Currency, a code with no name', 'ZWL (no longer in use) leads'],
  'currency-none': ['No such currency', 'Clear search'],
  'currency-refused': [
    'Amounts already recorded',
    'The saved currency is back, and the list is locked',
  ],
  'not-saved': ['Not saved', 'The next press goes through'],
  changed: ['Somebody else saved first', 'Save is off until the latest is shown'],
  'changed-question': ['Show the latest?', 'Asked before it replaces what was typed'],
  'latest-not-loaded': ['The latest did not load', 'What was typed stays; Show the latest again'],
  'latest-loaded': ['The latest version', 'Another host’s end, 16:00'],
  forbidden: ['No longer allowed', 'What was typed stays, and Save is off'],
  gone: ['No longer available', 'What was typed stays; Back to Events'],
  ended: ['Ended while Dates was open', 'Read, and nothing opens'],
  over: ['An event that is over', 'Dates says why it does not open'],
  'called-off': ['An event called off', 'Dates says why it does not open'],
  leaving: ['Leaving with a change', 'Keep editing, or discard it'],
  'next-not-saved': ['Press Save: not saved', 'The first save fails, the next goes through'],
  'next-changed': ['Press Save: somebody else saved', 'The latest fails to load once, then loads'],
  'next-changed-over': [
    'Press Save in Dates: over by then',
    'Show the latest closes Dates to its row',
  ],
  'next-changed-called-off': [
    'Press Save in Dates: called off by then',
    'Show the latest closes Dates to its row',
  ],
  'next-forbidden': ['Press Save: no longer allowed', 'From any part'],
  'next-gone': ['Press Save: no longer available', 'From any part'],
  'next-ended': ['Press Save in Dates: ended by then', 'Every other part still saves'],
  'next-currency': ['Press Save in Currency: refused', 'Every other part still saves'],
};

export const stateHref = (state: StateKey) => `/demo/edit-part?state=${state}` as const;

export const EDIT_PART_BOARDS = STATE_KEYS.map((state) => {
  const [title, what] = SAYS[state];

  return { state, title, what, href: stateHref(state) };
});
