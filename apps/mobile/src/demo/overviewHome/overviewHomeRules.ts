import type { GlyphName } from '../../components/Glyph.tsx';
import { type ManageKey, manageOf } from '../../kit/eventOverview.ts';
import type { LayoutKind } from '../../layout/classify.ts';

export type OverviewState = 'populated' | 'dayOf' | 'draft';

export const OVERVIEW_STATES: readonly { key: OverviewState; label: string }[] = [
  { key: 'populated', label: 'Live, three weeks out' },
  { key: 'dayOf', label: 'Live, on the day' },
  { key: 'draft', label: 'Draft without optional details' },
];

export type OverviewPage = 'people' | 'about' | 'settings';

export const PAGES: Record<OverviewPage, { title: string; line: string }> = {
  people: { title: 'Guests, hosts and team', line: 'Who is coming, who hosts, who works it' },
  about: { title: 'About this event', line: 'Description, dates and venue' },
  settings: { title: 'Event settings', line: 'Guests’ page, notifications and Manage' },
};

export const PAGE_ORDER: readonly OverviewPage[] = ['people', 'about', 'settings'];

export interface SampleEvent {
  name: string;
  status: string;
  date: string;
  dateShort: string;
  starts: string;
  ends: string | null;
  /** Its first and last moments, where it runs over more than one day. */
  when?: string | undefined;
  venue: string | null;
  address: string | null;
  countdown: string | null;
  description: string | null;
  replyBy: string | null;
  type: string;
  currency: string | null;
  /** The Currency row's own name, where its form opens in another language. */
  currencyLabel?: string;
  hosts: readonly string[];
  team: readonly { name: string; role: string }[];
  guests: { coming: number; notReplied: number; cantMake: number } | null;
}

const LIVE: SampleEvent = {
  name: 'Ada and Tunde’s wedding',
  status: 'Live',
  date: 'Saturday, Jun 13',
  dateShort: 'Sat, Jun 13',
  starts: '14:00',
  ends: '23:30',
  venue: 'The Glasshouse',
  address: '12 Bourdillon Road, Ikoyi, Lagos',
  countdown: 'In 3 weeks',
  description: 'Church service at two, then dinner and dancing in the garden.',
  replyBy: 'Fri, Jun 5',
  type: 'Wedding',
  currency: 'Nigerian naira (NGN)',
  hosts: ['Ada Okafor', 'Tunde Bello'],
  team: [
    { name: 'Funmi Adeyemi', role: 'Owner' },
    { name: 'Kemi Ojo', role: 'Coordinator' },
    { name: 'Daniel Eze', role: 'Front of house' },
  ],
  guests: { coming: 86, notReplied: 24, cantMake: 9 },
};

const DAY_OF: SampleEvent = { ...LIVE, countdown: 'Today' };

const DRAFT: SampleEvent = {
  name: 'Summer garden party',
  status: 'Draft',
  date: 'Saturday, Aug 8',
  dateShort: 'Sat, Aug 8',
  starts: '18:00',
  ends: null,
  venue: null,
  address: null,
  countdown: null,
  description: null,
  replyBy: null,
  type: 'Party',
  currency: null,
  hosts: [],
  team: [{ name: 'Funmi Adeyemi', role: 'Owner' }],
  guests: null,
};

export function sampleOf(state: OverviewState): SampleEvent {
  return state === 'draft' ? DRAFT : state === 'dayOf' ? DAY_OF : LIVE;
}

/** The banner's line: date, time and venue, each only when the event has it. */
export function bannerLine(event: SampleEvent): string {
  const time = event.ends == null ? event.starts : `${event.starts} to ${event.ends}`;
  return [event.dateShort, time, event.venue].filter((part) => part != null).join(' · ');
}

export interface NextRow {
  key: string;
  label: string;
  value: string;
  to: Destination | ExistingFlow | null;
}

export interface NextCard {
  heading: string;
  rows: readonly NextRow[];
}

const ALL_DATES: NextRow = { key: 'allDates', label: 'All dates', value: '', to: 'allDates' };

/** Setup steps lead a draft; on the day, today's day-of entry points lead; otherwise Needs you, then Coming up. */
export function whatsNext(state: OverviewState): readonly NextCard[] {
  switch (state) {
    case 'draft':
      return [
        {
          heading: 'Finish setting up',
          rows: [
            { key: 'venue', label: 'Add a venue', value: '', to: 'next-venue' },
            { key: 'guests', label: 'Add guests', value: '', to: 'next-guests' },
            { key: 'live', label: 'Make it live', value: '', to: 'next-live' },
          ],
        },
        { heading: 'Coming up', rows: [ALL_DATES] },
      ];
    case 'dayOf':
      return [
        {
          heading: 'Today',
          rows: [
            { key: 'night', label: 'Your night', value: '14:00 to 23:30', to: 'next-night' },
            {
              key: 'station',
              label: 'Kitchen station',
              value: 'Pick a station',
              to: 'next-station',
            },
            { key: 'floor', label: 'Floor', value: 'All tables · Starters', to: 'next-floor' },
          ],
        },
        { heading: 'Coming up', rows: [ALL_DATES] },
      ];
    case 'populated':
      return [
        {
          heading: 'Needs you',
          rows: [
            { key: 'seating', label: 'Share the seating plan', value: 'Due Wed, Jun 3', to: null },
            {
              key: 'finalDue',
              label: 'Final numbers to the venue',
              value: 'Due Mon, Jun 8',
              to: null,
            },
          ],
        },
        {
          heading: 'Coming up',
          rows: [
            { key: 'replyBy', label: 'Replies close', value: 'Fri, Jun 5', to: 'next-reply-by' },
            {
              key: 'final',
              label: 'Final numbers to the venue',
              value: 'Mon, Jun 8',
              to: 'next-final',
            },
            ALL_DATES,
          ],
        },
      ];
  }
}

export const DESTINATIONS = {
  'tile-guests': { title: 'Guests', thing: 'the Coming tile', opens: 'Guests, filtered to Coming' },
  'tile-venue': { title: 'Venue', thing: 'the Venue tile', opens: 'the venue’s details' },
  'next-venue': { title: 'Venue', thing: 'Add a venue', opens: 'the venue form' },
  'next-guests': { title: 'Guests', thing: 'Add guests', opens: 'Guests, ready to add' },
  'next-live': { title: 'Make it live', thing: 'Make it live', opens: 'the Make it live check' },
  'next-night': { title: 'Your night', thing: 'Your night', opens: 'Your night' },
  'next-station': {
    title: 'Kitchen station',
    thing: 'Kitchen station',
    opens: 'the station picker',
  },
  'next-floor': { title: 'Floor', thing: 'Floor', opens: 'Floor' },
  'next-final': { title: 'Final numbers', thing: 'Final numbers', opens: 'the final numbers' },
  'next-reply-by': { title: 'Reply by', thing: 'Replies close', opens: 'the Reply by form' },
  'menu-edit': { title: 'Edit', thing: 'Edit in the page actions', opens: 'the event form' },
  'menu-share': { title: 'Share', thing: 'Share in the page actions', opens: 'the share sheet' },
  'people-listed': { title: 'Guests', thing: 'On the list', opens: 'Guests' },
  'people-coming': { title: 'Guests', thing: 'Coming', opens: 'Guests, filtered to Coming' },
  'people-not-replied': {
    title: 'Guests',
    thing: 'Not replied',
    opens: 'Guests, filtered to Not replied',
  },
  'people-cant-make': {
    title: 'Guests',
    thing: 'Can’t make it',
    opens: 'Guests, filtered to Can’t make it',
  },
  'people-add-guests': { title: 'Guests', thing: 'Add guests', opens: 'Guests, ready to add' },
  'people-hosts': { title: 'Hosts', thing: 'Hosts', opens: 'the hosts form' },
  'people-add-host': { title: 'Hosts', thing: 'Add a host', opens: 'the hosts form' },
  'people-team': { title: 'People', thing: 'Team', opens: 'People, this event’s team' },
  'about-description': {
    title: 'Description',
    thing: 'Description',
    opens: 'the description form',
  },
  'about-reply-by': { title: 'Reply by', thing: 'Reply by', opens: 'the Reply by form' },
  'about-venue': { title: 'Venue', thing: 'Venue', opens: 'the venue form' },
  'about-name': { title: 'Name and cover', thing: 'Name', opens: 'the name form' },
  'about-cover': { title: 'Name and cover', thing: 'Cover', opens: 'the cover form' },
  'about-type': { title: 'Type', thing: 'Type', opens: 'the type form' },
  'about-currency': { title: 'Currency', thing: 'Currency', opens: 'the currency form' },
  'settings-preview': {
    title: 'Guests’ page',
    thing: 'Preview guests’ page',
    opens: 'the guests’ page preview',
  },
  'settings-notifications': {
    title: 'Notifications',
    thing: 'Notification settings',
    opens: 'Settings, Notifications',
  },
  'settings-pause': { title: 'Pause', thing: 'Pause', opens: 'the Pause check' },
  'settings-call-off': { title: 'Call off', thing: 'Call off…', opens: 'the Call off check' },
  'settings-end-now': { title: 'End now', thing: 'End now…', opens: 'the End now check' },
  'settings-delete': { title: 'Delete event', thing: 'Delete event…', opens: 'the Delete check' },
  bell: { title: 'Notifications', thing: 'the bell', opens: 'this event’s notifications' },
} as const;

export type Destination = keyof typeof DESTINATIONS;

/** Taps that open a flow the demo already has go there rather than to a stand-in page. */
export const EXISTING_FLOWS = {
  allDates: '/demo/all-dates',
  duplicate: '/demo/events/evt-wed-4?state=duplicate',
} as const;

export type ExistingFlow = keyof typeof EXISTING_FLOWS;

export function overviewStateOf(name: string | undefined): OverviewState {
  return OVERVIEW_STATES.find((state) => state.key === name)?.key ?? 'populated';
}

export function overviewPageOf(name: string | undefined): OverviewPage {
  return PAGE_ORDER.find((page) => page === name) ?? 'people';
}

export function menuOpenOf(flag: string | undefined): boolean {
  return flag === 'open';
}

export function destinationOf(name: string | undefined): Destination | null {
  return name != null && Object.hasOwn(DESTINATIONS, name) ? (name as Destination) : null;
}

export function homeHref(state: OverviewState, menu = false): string {
  return `/demo/overview-home?state=${state}${menu ? '&menu=open' : ''}`;
}

export function pageHref(page: OverviewPage, state: OverviewState): string {
  return `/demo/overview-home-page?page=${page}&state=${state}`;
}

export function destinationHref(to: Destination): string {
  return `/demo/overview-home-to?what=${to}`;
}

export function hrefOf(to: Destination | ExistingFlow): string {
  return Object.hasOwn(EXISTING_FLOWS, to)
    ? EXISTING_FLOWS[to as ExistingFlow]
    : destinationHref(to as Destination);
}

export function opensSentence(to: Destination): string {
  const { thing, opens } = DESTINATIONS[to];
  return `In the product, ${thing} opens ${opens}, as it does from today’s Overview.`;
}

/** iPad puts What’s next and the three links side by side; a phone stacks What’s next first. */
export function nextBesideLinks(kind: LayoutKind): boolean {
  return kind !== 'phone';
}

/** Manage's labels as today's Overview words them; each line is the first sentence of today's. */
export const MANAGE: Record<
  ManageKey,
  { glyph: GlyphName; label: string; line: string; to: Destination | ExistingFlow }
> = {
  duplicate: {
    glyph: 'copy',
    label: 'Duplicate',
    line: 'Makes a new draft with the same name.',
    to: 'duplicate',
  },
  pause: {
    glyph: 'pause',
    label: 'Pause',
    line: 'Guests can’t reply until you resume it.',
    to: 'settings-pause',
  },
  callOff: {
    glyph: 'slash',
    label: 'Call off…',
    line: 'It won’t go ahead. You can’t undo this.',
    to: 'settings-call-off',
  },
  endNow: {
    glyph: 'flag',
    label: 'End now…',
    line: 'It will be over for everybody.',
    to: 'settings-end-now',
  },
  delete: {
    glyph: 'x',
    label: 'Delete event…',
    line: 'Removes the event for your whole team.',
    to: 'settings-delete',
  },
};

const STARTS_AT = '2026-06-13T14:00:00+01:00';
const NOW: Record<OverviewState, string> = {
  populated: '2026-05-23T10:00:00+01:00',
  dayOf: '2026-06-13T10:00:00+01:00',
  draft: '2026-05-23T10:00:00+01:00',
};

/** What Manage offers, by the product's own rule for the event's phase. */
export function manageFor(state: OverviewState): ManageKey[] {
  return manageOf(
    { startsAt: STARTS_AT },
    state === 'draft' ? 'draft' : 'live',
    new Date(NOW[state]),
  );
}

/** One event as the three pages show it, and what its reader may do there. */
export interface PageShown {
  event: SampleEvent;
  /** Guests on the list of an event that has invited nobody yet; null where there are none to count. */
  listed: number | null;
  /** Why the dates can no longer be changed, once the event is over or called off. Reply by goes with them. */
  locked?: string | null;
  /** Whether the reader edits the event: otherwise its details are read, not pressed. */
  edits: boolean;
  /** What Manage offers this reader; with nothing to offer the card is left out. */
  manage: readonly ManageKey[];
  flows: Record<ExistingFlow, string>;
}

export function shownOf(state: OverviewState): PageShown {
  return {
    event: sampleOf(state),
    listed: null,
    edits: true,
    manage: manageFor(state),
    flows: EXISTING_FLOWS,
  };
}
