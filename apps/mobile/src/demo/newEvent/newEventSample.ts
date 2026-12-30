import { CURRENCY_CODES, type EventType } from '@soirely/domain';

import type { Places } from '../editPart/VenueForm.tsx';
import type { Draft } from '../editPart/partRules.ts';
import { EVENT_ENQUIRIES, MEMBERS, filledFrom } from '../enquiries/EnquiryToEventModel.ts';
import { type SampleEvent, SIX_HOSTS, type Suggestion } from '../events/EventsSample.ts';
import {
  type Host,
  type ListDraft,
  draftOf as listOf,
} from '../repeatingList/repeatingListRules.ts';
import { SAMPLE } from '../samples.ts';

export const TODAY = '2026-10-24';
export const NOW = `${TODAY}T08:41:00Z`;
export const NEW_ID = 'evt-new';
const LONDON = 'Europe/London';
const LAGOS = 'Africa/Lagos';

/** What a new event starts with, out of the organisation's settings. */
export const ORG = { name: SAMPLE.organisation, zone: LONDON, currency: 'GBP' } as const;

export const listed = (names: readonly string[]): ListDraft<Host> =>
  listOf(names.map((name, at) => ({ key: at + 1, name })));

export const BLANK: Draft = {
  name: '',
  type: '',
  startDate: '',
  startTime: '',
  endDate: '',
  endTime: '',
  zone: ORG.zone,
  venue: '',
  address: '',
  note: '',
  hosts: listed(['']),
  currency: ORG.currency,
};

export const FILLED: Draft = {
  ...BLANK,
  name: 'Adaeze & Tunde’s wedding',
  type: 'wedding',
  startDate: '2026-11-05',
  startTime: '18:00',
  endDate: '2026-11-07',
  endTime: '15:00',
  venue: 'The Ashcombe Rooms',
  address: '14 Wrenfield Square, London W1',
  note: 'Use the garden gate on Wrenfield Square. Doors open at 17:30.',
  hosts: listed(SIX_HOSTS.slice(0, 2)),
};

export const NEW_EVENT: SampleEvent = {
  id: NEW_ID,
  name: '',
  type: 'other',
  venue: null,
  arrivalNote: null,
  timeZone: ORG.zone,
  startsAt: NOW,
  endsAt: NOW,
  hosts: [],
  currency: ORG.currency,
  status: 'draft',
  concludedAt: null,
  photo: false,
};

export const LAGOS_VENUE: Suggestion = {
  name: '18 Admiralty Way',
  address: 'Lekki, Lagos',
  timeZone: LAGOS,
};

const SUGGESTED: readonly Suggestion[] = [
  { name: 'Wrenfield Square', address: 'London W1', timeZone: LONDON },
  { name: 'Wrenfield Road', address: 'London SW6', timeZone: LONDON },
  { name: 'Wrenfield Gardens', address: 'Edgware HA8', timeZone: LONDON },
  LAGOS_VENUE,
];

export const inFull = ({ name, address }: Suggestion): string => `${name}, ${address}`;

const LEAST = 3;

/** As the app has it, only the address is filled in: the venue's name is the reader's own. */
export const PLACES: Places = {
  find: (typed) => {
    const sought = typed.trim().toLowerCase();

    return sought.length < LEAST
      ? []
      : SUGGESTED.filter((one) => inFull(one).toLowerCase().includes(sought));
  },
  fills: (one) => ({ address: inFull(one) }),
};

const { ifeoma } = EVENT_ENQUIRIES;

export const ENQUIRY = {
  id: ifeoma.id,
  client: ifeoma.client,
  lead: ifeoma.assignedTo.name,
  leads: [ifeoma.assignedTo.name, ...MEMBERS],
} as const;

export function enquired(typeWords: (type: EventType) => string): Draft {
  const { hosts, start, end, venueName, timeZone, currency, type } = filledFrom(
    ifeoma,
    CURRENCY_CODES,
    { timeZone: ORG.zone, currency: ORG.currency },
  );

  return {
    ...BLANK,
    name: type === '' ? ifeoma.client : `${ifeoma.client} · ${typeWords(type)}`,
    type,
    startDate: start.date,
    endDate: end.date,
    zone: timeZone,
    venue: venueName,
    hosts: listed(hosts.map((one) => one.name)),
    currency,
  };
}
