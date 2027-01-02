import { STATE_KEYS, type StateKey } from './newEventStates.ts';

const SAYS: Readonly<Record<StateKey, readonly [title: string, what: string]>> = {
  empty: ['New event', 'Fill it in, create it, and its Overview opens'],
  filled: ['Filled in', 'The sample wedding, ready to create'],
  suggestions: ['Address suggestions', 'As the address is typed; one fills in the address alone'],
  'lookup-down': ['No address lookup', 'Any address can still be typed'],
  'venue-zone': ['A venue in another time zone', 'Use its zone, or keep the event’s'],
  'venue-zone-used': ['The venue’s time zone used', 'Dates and times stay as they were typed'],
  'start-moved': ['The start moved a day', 'The end moves with it, and says so'],
  'clocks-forward': ['01:30 as the clocks go forward', 'The box takes 02:30, and says so'],
  'clocks-back': ['01:30 as the clocks go back', 'The first is kept, and nothing is said'],
  hosts: ['Hosted by', 'One host’s moves open'],
  'hosts-removed': ['A host removed', 'Undo, by name'],
  'hosts-six': ['Six hosts', 'As many as an event can have'],
  'hosts-none': ['No host yet', 'An event is created without one'],
  'hosts-twice': ['A host named twice', 'Refused at the second'],
  refused: ['Two required fields missing', 'Each leaves the summary as it is filled in'],
  'refused-four': ['Four required fields missing', 'An empty form, as its first press left it'],
  'ends-missing': ['Only the end missing', 'Press Create event from the foot of the page'],
  'refused-end-host': ['An end and a host missing', 'Named in the page’s order'],
  'refused-host': ['A host with no name', 'Named in the summary, refused at its field'],
  'refused-end-before': ['The end before the start', 'Said over Create event, and under Ends'],
  creating: ['Creating', 'Nothing else answers, and another press sends nothing'],
  'not-created': ['Not created', 'All that was typed stays; the next press creates it'],
  created: ['Created', 'Its Overview opens by itself'],
  leaving: ['Leaving with something typed', 'Keep editing, or leave without saving'],
  enquiry: ['From an enquiry', 'Filled in from it, with a lead'],
  'enquiry-no-lead': ['From an enquiry, no lead', 'Choose one, or create the event without'],
  'enquiry-lead': ['Choose a lead', 'The organisation’s members'],
  'read-only': ['The organisation is read-only', 'Refused as it is created; the form is kept'],
  type: ['Type', 'Every kind the app has, and a search'],
  'time-zone': ['Time zone', 'The whole list, open at the one chosen'],
  currency: ['Currency', 'The organisation’s own leads'],
  'currency-none': ['No such currency', 'Clear search'],
  lagos: ['Lagos and naira', 'Times in Lagos, and Nigerian Naira (NGN); then create it'],
  'lagos-zone': ['Lagos · Time zone', 'Lagos (UTC+01:00) ticked, as the field has it'],
  'lagos-currency': ['Lagos · Currency', 'Each by its name, then its code once'],
  'aden-start': ['Aden · start time', 'The clock’s title: Times in Aden'],
  'zone-unlisted': [
    'A zone and a currency with no name',
    'Rio Gallegos, and ZWL (no longer in use)',
  ],
  'zone-none': ['No time zone, no currency', 'Each box asks for one, and no line names a city'],
  'zone-missing': [
    'Only the time zone missing',
    'Press Create event: it is the one named, until one is chosen',
  ],
  'new-york': ['New York in March', 'UTC-04:00 on 20 March 2027; choose 20 January for UTC-05:00'],
  'new-york-zone': ['New York in March · Time zone', 'Every row as it is at that start'],
  'new-york-clocks': ['New York as its clocks change', '01:30 to 03:30, at the start’s UTC-05:00'],
  'new-york-no-start': ['New York, no start yet', 'UTC-05:00, as Account has it today'],
  'new-york-no-start-zone': ['New York, no start yet · Time zone', 'Every row as it is today'],
  cover: ['A cover photo chosen', 'Change, adjust or remove it'],
  'cover-crop': ['Crop photo', 'The Cover editor’s own, over the form'],
  'next-not-created': ['Press Create event: not created', 'The next press goes through'],
  'next-read-only': ['Press Create event: read-only', 'The next press goes through'],
};

export const stateHref = (state: StateKey) => `/demo/new-event?state=${state}` as const;

export const NEW_EVENT_BOARDS = STATE_KEYS.map((state) => {
  const [title, what] = SAYS[state];

  return { state, title, what, href: stateHref(state) };
});
