import { type Draft, listed } from '../editPart/partRules.ts';
import { SIX_HOSTS } from '../events/EventsSample.ts';
import type { Wall } from '../events/startOffsets.ts';
import { NEW_YORK, UNLISTED_ZONE, UNNAMED_CURRENCY } from '../events/readableLabels.ts';
import { removedAt } from '../repeatingList/repeatingListRules.ts';
import { BLANK, FILLED, LAGOS_VENUE, inFull } from './newEventSample.ts';

export const CARDS = ['about', 'when', 'venue', 'hosts', 'lead', 'cover', 'zone'] as const;
export type CardKey = (typeof CARDS)[number];

/** What a press of Create event is answered with. After the last of them every press creates the event. */
export type Answer = 'failed' | 'readOnly';

/** A page part-way through already, for a state that opens there. */
export interface Opens {
  draft?: Draft;
  /** A start as if it was picked just now: the end has moved with it. */
  starts?: Wall;
  /** The card in sight. */
  at?: CardKey;
  refused?: true;
  send?: 'sending' | 'failed' | 'created';
  shows?: 'leaving' | 'readOnly' | 'type' | 'timeZone' | 'currency' | 'lead' | 'startTime';
  search?: string;
  offers?: string;
  /** The address is still being typed. */
  looks?: true;
  down?: true;
  /** The host whose moves are open. */
  moves?: number;
  noLead?: true;
  cover?: 'photo' | 'crop';
}

export interface Start {
  opens: Opens;
  enquiry?: true;
  answers?: readonly Answer[];
}

const page = (opens: Opens = {}): Start => ({ opens });
const filled = (change: Partial<Draft>, opens: Opens = {}): Start =>
  page({ ...opens, draft: { ...FILLED, ...change } });

const THREE = listed(SIX_HOSTS.slice(0, 3));
const UNHOSTED = listed(['Adaeze Obi', '']);
const LAGOON = {
  venue: 'Lagoon Terrace Hall',
  address: inFull(LAGOS_VENUE),
  note: '',
};

/** sc-190508's events: what each says of its time zone and its currency. */
const IN_LAGOS = { zone: LAGOS_VENUE.timeZone, currency: 'NGN' };
const onDay = (day: string, startTime: string, endTime: string) => ({
  zone: NEW_YORK,
  startDate: day,
  startTime,
  endDate: day,
  endTime,
});
const MARCH = onDay('2027-03-20', '14:00', '23:00');
const CLOCKS_CHANGE = onDay('2027-03-14', '01:30', '03:30');
const NO_START = { zone: NEW_YORK, startDate: '', startTime: '', endDate: '', endTime: '' };

/** What each link opens on. Everything after it is reached by pressing. */
const STARTS = {
  empty: page(),
  filled: filled({}),
  suggestions: filled({ address: 'Wrenfield', note: '' }, { at: 'venue', looks: true }),
  'lookup-down': filled({ address: 'Wrenfield Sq', note: '' }, { at: 'venue', down: true }),
  'venue-zone': filled(LAGOON, { at: 'venue', offers: LAGOS_VENUE.timeZone }),
  'venue-zone-used': filled({ ...LAGOON, zone: LAGOS_VENUE.timeZone }, { at: 'when' }),
  'start-moved': filled({}, { at: 'when', starts: { date: '2026-11-06', time: '18:00' } }),
  'clocks-forward': filled({}, { at: 'when', starts: { date: '2027-03-28', time: '01:30' } }),
  'clocks-back': filled({}, { at: 'when', starts: { date: '2027-10-31', time: '01:30' } }),
  hosts: filled({ hosts: THREE }, { at: 'hosts', moves: 2 }),
  'hosts-removed': filled({ hosts: removedAt(THREE, 2, SIX_HOSTS[2] ?? '') }, { at: 'hosts' }),
  'hosts-six': filled({ hosts: listed(SIX_HOSTS) }, { at: 'hosts' }),
  'hosts-none': filled({ hosts: listed([]) }, { at: 'hosts' }),
  'hosts-twice': filled(
    { hosts: listed(['Adaeze Obi', 'Adaeze Obi']) },
    { at: 'hosts', refused: true },
  ),
  refused: filled({ name: '', type: '' }, { refused: true }),
  'refused-four': page({ draft: BLANK, refused: true }),
  'ends-missing': filled({ endDate: '', endTime: '' }, { at: 'zone' }),
  'refused-end-host': filled({ endDate: '', endTime: '', hosts: UNHOSTED }, { refused: true }),
  'refused-host': filled({ hosts: UNHOSTED }, { at: 'hosts', refused: true }),
  'refused-end-before': filled({ endDate: '2026-11-04' }, { at: 'when', refused: true }),
  creating: filled({}, { at: 'zone', send: 'sending' }),
  'not-created': filled({}, { at: 'zone', send: 'failed' }),
  created: filled({}, { at: 'zone', send: 'created' }),
  leaving: filled({}, { shows: 'leaving' }),
  enquiry: { opens: {}, enquiry: true },
  'enquiry-no-lead': { opens: { at: 'lead', noLead: true }, enquiry: true },
  'enquiry-lead': { opens: { at: 'lead', shows: 'lead' }, enquiry: true },
  'read-only': filled({}, { at: 'zone', shows: 'readOnly' }),
  type: page({ shows: 'type' }),
  'time-zone': filled({}, { at: 'zone', shows: 'timeZone' }),
  currency: filled({}, { at: 'zone', shows: 'currency' }),
  'currency-none': filled({}, { at: 'zone', shows: 'currency', search: 'zzz' }),
  lagos: filled(IN_LAGOS, { at: 'zone' }),
  'lagos-zone': filled(IN_LAGOS, { at: 'zone', shows: 'timeZone' }),
  'lagos-currency': filled(IN_LAGOS, { at: 'zone', shows: 'currency' }),
  'aden-start': filled({ zone: 'Asia/Aden' }, { at: 'when', shows: 'startTime' }),
  'zone-unlisted': filled({ zone: UNLISTED_ZONE, currency: UNNAMED_CURRENCY }, { at: 'zone' }),
  'zone-none': filled({ ...NO_START, zone: '', currency: '' }, { at: 'zone' }),
  'zone-missing': filled({ zone: '' }, { at: 'zone' }),
  'new-york': filled(MARCH, { at: 'zone' }),
  'new-york-zone': filled(MARCH, { at: 'zone', shows: 'timeZone' }),
  'new-york-clocks': filled(CLOCKS_CHANGE, { at: 'zone' }),
  'new-york-no-start': filled(NO_START, { at: 'zone' }),
  'new-york-no-start-zone': filled(NO_START, { at: 'zone', shows: 'timeZone' }),
  cover: filled({}, { at: 'cover', cover: 'photo' }),
  'cover-crop': filled({}, { at: 'cover', cover: 'crop' }),
  'next-not-created': { ...filled({}), answers: ['failed'] },
  'next-read-only': { ...filled({}), answers: ['readOnly'] },
} as const satisfies Record<string, Start>;

export type StateKey = keyof typeof STARTS;
export const STATE_KEYS = Object.keys(STARTS) as readonly StateKey[];

export const stateKeyOf = (raw: string | undefined): StateKey =>
  STATE_KEYS.find((key) => key === raw) ?? 'empty';

export const startOf = (key: StateKey): Start => STARTS[key];

/** Where Cancel goes back to. */
export const OPENERS = ['today', 'events', 'calendar', 'enquiry'] as const;
export type Opener = (typeof OPENERS)[number];

export const newEventFrom = (opener: Opener): string => `/demo/new-event?from=${opener}`;

export const openerOf = (raw: string | undefined): Opener | null =>
  OPENERS.find((one) => one === raw) ?? null;

export const cardOf = (raw: string | undefined): CardKey | undefined =>
  CARDS.find((one) => one === raw);
