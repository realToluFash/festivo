import { REPLY_KEY } from '@soirely/domain';
import i18next from 'i18next';

import type { CueLang } from './cueLinks.ts';
import { BAR, DOOR_EVENT } from './doorCode.ts';
import type { Reply } from './guests.ts';
import { type Night, nightOf } from './myNight.ts';
import { HUGO } from './redeem.ts';
import type { DemoLink } from './settings.ts';

export type DoorReply = Extract<
  Reply,
  'coming' | 'notSure' | 'notComing' | 'held' | 'noReply' | 'walkIn'
>;

export interface DoorPerson {
  id: string;
  name: string | null;
  reply: DoorReply;
  host: string | null;
  arrivedAt: string | null;
  by: string | null;
  erased?: boolean;
}

export type Holder = 'shift' | 'code';
export type Phase = 'open' | 'before';
export type Gone = 'link_gone' | 'outside_window' | 'outside_window_ended' | 'level_view';

export const CHECK_IN_STATES = [
  'list',
  'searching',
  'companions',
  'arrived',
  'long_word',
  'undone',
  'no_match',
  'walk_in',
  'walk_in_blank',
  'invalid_name',
  'walk_in_duplicate',
  'not_recorded',
  'live',
  'mixed_erased',
  'all_erased',
  'before_open',
  'loading',
  'empty',
  'empty_closed',
  'offline',
  'offline_back',
  'link_gone',
  'outside_window',
  'outside_window_ended',
  'level_view',
  'not_signed_in',
] as const;

export type CheckInState = (typeof CHECK_IN_STATES)[number];

export function checkInStateOf(value: string | null): CheckInState {
  return CHECK_IN_STATES.find((one) => one === value) ?? 'list';
}

/** sc-60684: whether anyone on the event has a taken seat; until then no row carries a seat line. */
export type Seating = 'seated' | 'none';

export function seatingOf(value: string | null): Seating {
  return value === 'none' ? 'none' : 'seated';
}

export function holderOf(value: string | null): Holder {
  return value === 'code' ? 'code' : 'shift';
}

export const NAME_MOST = 200;
export const NOW = '19:42';
/** Today at 19:45, so the shared band reads "Offline · as of 19:45". */
export const OFFLINE_SINCE = (() => {
  const at = new Date();
  at.setHours(19, 45, 0, 0);

  return at;
})();
export const OPENS_AT = '16:00';
export const SHIFT_NAME = 'Bisi Adeyemi';
export const OTHER = 'Samuel Okafor';
export const JOB = 'Door';
/** Sign out on the shift page opened from the staff link lands on Confirm it's you, with "Signed out." as a status above it (sc-4235). From check-in's Your shift it stays put (ShiftPage). */
export const SIGNED_OUT_HREF = '/demo/staff-sign-in?state=signed-out';
export const LONG_NAME =
  'Kunle Adeyemi with his driver and the two security men from the Lagos office, who were not on the list, but the host said on the phone at six to let all of them in at the side gate by the car park on Ozumba Mbadiwe Avenue';

/** The shift page check-in leads back to: sc-3915's Your night, for a door job with no station, so it is headed "Tonight you're on Door". */
export function doorNight(): Night {
  return { ...nightOf('no_station'), event: DOOR_EVENT, name: SHIFT_NAME, job: JOB };
}

/** The job beside the event's name: the shift's, or the label of the code a door-code holder came in on, as "You're in for…" shows it. */
export function jobOf(holder: Holder): string {
  return holder === 'code' ? (BAR.label ?? JOB) : JOB;
}

export function meOf(holder: Holder): string {
  return holder === 'code' ? HUGO.name : SHIFT_NAME;
}

/** sc-1454's words, as the app's check-in has them, and the browser's own from sc-28230's Design section. */
export const CW = {
  title: 'Check-in',
  count: (arrived: number, expected: number) => `${arrived} of ${expected} arrived`,
  search: 'Search by name',
  clear: 'Clear search',
  guestOf: (host: string) => `Guest of ${host}`,
  erased: 'Erased guest',
  undone: 'Arrival undone',
  announced: (name: string, time: string) => `${name} arrived at ${time}.`,
  notRecorded: 'Not recorded. Try again.',
  noMatch: (typed: string) => `Nobody on the list matches “${typed}”.`,
  addWalkIn: 'Add walk-in',
  fullName: 'Full name',
  addMark: 'Add and mark arrived',
  walkHint: 'They are added to the list as a walk-in and marked arrived now.',
  blank: 'Enter their full name.',
  tooLong: `Shorten the name to ${NAME_MOST} characters or fewer.`,
  same: (name: string) => `${name} is already on the list`,
  markThem: 'Mark them arrived',
  addNew: 'Add as someone new',
  cancel: 'Cancel',
  added: (name: string, time: string) => `${name} added as a walk-in. Arrived at ${time}.`,
  opensAt: (time: string) => `Check-in opens at ${time}`,
  opensBody: (time: string) =>
    `Search works now. Arrivals and walk-ins can be recorded from ${time}.`,
  emptyTitle: 'Nobody is on the list yet',
  emptyLine: 'Anyone who arrives can be added as a walk-in.',
  loading: 'Loading the list',
  backShift: 'Your shift',
  gone: {
    title: 'This link does not work.',
    body: 'It may have been replaced, or it is no longer in use.',
    next: 'Open the newest link you were sent, or ask the person who sent it.',
    foot: 'Nothing stays on this device.',
  },
  notYet: {
    title: 'This link works from 05:00 on Saturday, Oct 24.',
    body: 'It opens 12 hours before your first shift.',
    next: 'Open this link again then. It stays the same.',
    foot: 'This link is yours alone. Nothing stays on this device.',
  },
  linkEnded: {
    title: 'This link has ended.',
    body: 'Staff links stop working 2 hours after your last shift, or when the event ends.',
    next: 'If you are working another event, you will get a new link for it.',
    foot: 'Nothing stays on this device.',
  },
  notSignedIn: {
    title: 'Sign in from your link or code',
    body: 'Open the link we sent you, or enter your door code again.',
    cta: 'Enter a door code',
  },
  connectionBack: 'Demo: the connection is back',
  noSeat: 'No seat yet',
} as const;

/** A row's own words as the product says them. `?lang=` shows its longest buttons (sc-216306); the rest of the page stays in English. */
export function rowWords(lang: CueLang) {
  const t = i18next.getFixedT(lang);

  return {
    lang,
    reply: (reply: DoorReply) => t(REPLY_KEY[reply === 'notSure' ? 'maybe' : reply]),
    arrived: t('checkIn.arrived'),
    arrivedAt: (time: string, name: string | null) =>
      name == null ? t('checkIn.arrivedAt', { time }) : t('checkIn.arrivedAtBy', { time, name }),
    arriveName: (name: string) => t('checkIn.arrivedFor', { name }),
    undo: t('checkIn.undo'),
    undoName: (name: string) => t('checkIn.undoFor', { name }),
    notRecorded: t('checkIn.notRecorded'),
  };
}

/** Taken seats, in sc-4022's words with the host's own names and the table's saved chair (sc-202680); Tunde and Zainab have none saved. The held companions, the unseated and walk-ins read No seat yet. */
const SEATS: Readonly<Record<string, string>> = {
  adaeze: 'Row C, seat 14 · Upper balcony east',
  bisi: 'Table 4, seat 7 · Main hall',
  kemi: 'Table 4, seat 8 · Main hall',
  folasade: 'Table 2, seat 5',
  marie: 'Seat 3 · By the bar',
  tunde: 'Table 1 · Main hall',
  zainab: 'Table 2',
};

export function seatOf(id: string, seating: Seating): string | null {
  return seating === 'none' ? null : (SEATS[id] ?? CW.noSeat);
}

const ARRIVED_BEFORE: Readonly<Record<string, [string, string]>> = {
  bisi: ['19:31', OTHER],
  kemi: ['19:31', OTHER],
  tunde: ['19:36', '@me'],
};

const person = (
  id: string,
  name: string | null,
  reply: DoorReply,
  host: string | null = null,
): DoorPerson => ({ id, name, reply, host, arrivedAt: null, by: null });

/** sc-1454's fixture (CheckIn.dc.html): full names as the host typed them; two unnamed companions. */
export const PEOPLE: readonly DoorPerson[] = [
  person('adaeze', 'Chief Mrs Adaeze Okonkwo-Williams', 'notSure'),
  person('a1', null, 'held', 'adaeze'),
  person('a2', null, 'held', 'adaeze'),
  person('bisi', 'Bisi Adewale', 'coming'),
  person('kemi', 'Kemi Adewale', 'coming', 'bisi'),
  person('emeka', 'Dr Emeka Nwosu', 'noReply'),
  person('folasade', 'Folasade Bello', 'coming'),
  person('ifeoma', 'Ifeoma Chukwu', 'notComing'),
  person('marie', 'Marie-Claire Dubois', 'coming'),
  person('ngozi', 'Ngozi Eze', 'notSure'),
  person('tunde', 'Tunde Bakare', 'coming'),
  person('yetunde', 'Yetúndé Adébáyọ̀', 'noReply'),
  person('zainab', 'Zainab Sani-Bello', 'coming'),
  person('woods', 'Zainab Woods', 'noReply'),
];

/** One word wider than a phone's row, typed without its spaces. */
export const LONG_WORD = 'OluwadamilolaAdebayoOgunbanjoWilliams';

const WALKED_IN: DoorPerson = {
  id: 'walkin-1',
  name: 'Gbenga Alabi',
  reply: 'walkIn',
  host: null,
  arrivedAt: '19:38',
  by: OTHER,
};

/** The list once `ids` are erased (sc-212911): reply, seat, arrival and walk-in mark stay. An erased party is listed under E for Erased guest, since its old place would hint at the name. */
function erasedList(people: readonly DoorPerson[], ids: readonly string[]): DoorPerson[] {
  const collator = new Intl.Collator('en');
  const after = people.map((one) =>
    ids.includes(one.id) ? { ...one, name: null, erased: true } : one,
  );
  const hosts = after.filter((one) => one.host == null);

  return hosts
    .sort((a, b) => collator.compare(listedName(a), listedName(b)))
    .flatMap((host) => [host, ...after.filter((one) => one.host === host.id)]);
}

function listedName(one: DoorPerson): string {
  return one.erased ? CW.erased : (one.name ?? '');
}

/** An erased person reads Erased guest. An unnamed companion is named by their host's full name, numbered from the second as the product does (sc-188774). */
export function shownName(one: DoorPerson, people: readonly DoorPerson[]): string {
  if (one.erased) return CW.erased;
  if (one.name != null) return one.name;

  const host = people.find((other) => other.id === one.host);
  const unnamed = people.filter(
    (other) => other.host === one.host && other.name == null && !other.erased,
  );
  const nth = unnamed.indexOf(one) + 1;
  const words = CW.guestOf(host?.name ?? '');

  return nth > 1 ? `${words} · ${nth}` : words;
}

function folded(text: string): string {
  return text.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase();
}

function wordsOf(text: string): string[] {
  return folded(text)
    .split(/[\s\-‐-―]+/u)
    .filter(Boolean);
}

/** Every typed word starts a word of the name, accents and case ignored: "okon ada" finds Okonkwo-Williams, "kwo" does not. */
export function nameMatches(name: string, typed: string): boolean {
  const asked = wordsOf(typed);
  const has = wordsOf(name);

  return asked.length > 0 && asked.every((word) => has.some((one) => one.startsWith(word)));
}

export function sameName(a: string, b: string): boolean {
  return wordsOf(a).join(' ') === wordsOf(b).join(' ');
}

/** Erased guest is a label, not a name, so no search finds it. */
export function shownPeople(people: readonly DoorPerson[], typed: string): DoorPerson[] {
  if (typed.trim() === '') return [...people];

  const partyOf = (one: DoorPerson) => one.host ?? one.id;
  const hit = new Set(
    people.filter((one) => !one.erased && nameMatches(shownName(one, people), typed)).map(partyOf),
  );

  return people.filter((one) => hit.has(partyOf(one)));
}

export function nameProblem(name: string): string | null {
  const trimmed = name.trim();

  if (trimmed === '') return CW.blank;

  return [...trimmed].length > NAME_MOST ? CW.tooLong : null;
}

export function countOf(people: readonly DoorPerson[]): { arrived: number; expected: number } {
  const arrived = people.filter((one) => one.arrivedAt != null).length;
  const expected = people.filter((one) => one.reply === 'coming' || one.arrivedAt != null).length;

  return { arrived, expected };
}

export function arrive(
  people: readonly DoorPerson[],
  id: string,
  at: string,
  by: string,
): DoorPerson[] {
  return people.map((one) => (one.id === id ? { ...one, arrivedAt: at, by } : one));
}

/** Undoing a walk-in's arrival takes them off the list, as sc-1454 says. */
export function undo(people: readonly DoorPerson[], id: string): DoorPerson[] {
  return people
    .filter((one) => !(one.id === id && one.reply === 'walkIn'))
    .map((one) => (one.id === id ? { ...one, arrivedAt: null, by: null } : one));
}

export function addWalkIn(
  people: readonly DoorPerson[],
  name: string,
  at: string,
  by: string,
): DoorPerson[] {
  const id = `walkin-${people.filter((one) => one.reply === 'walkIn').length + 1}`;
  const walkIn: DoorPerson = { id, name, reply: 'walkIn', host: null, arrivedAt: at, by };
  const collator = new Intl.Collator('en');
  const before = people.findIndex(
    (one) => one.host == null && collator.compare(listedName(one), name) > 0,
  );

  return before < 0
    ? [...people, walkIn]
    : [...people.slice(0, before), walkIn, ...people.slice(before)];
}

export interface WalkInStart {
  name: string;
  checked: boolean;
  same: string | null;
}

export interface CheckInStart {
  people: DoorPerson[];
  phase: Phase;
  typed: string;
  walkIn: WalkInStart | null;
  failed: string | null;
  offline: boolean;
  fresh: readonly string[];
  said: string | null;
  toast: string | null;
  loading: boolean;
  live: boolean;
  gone: Gone | null;
  signedOut: boolean;
}

function seeded(arrivals: Readonly<Record<string, [string, string]>>, me: string): DoorPerson[] {
  return PEOPLE.map((one) => {
    const at = arrivals[one.id];

    return at == null ? one : { ...one, arrivedAt: at[0], by: at[1] === '@me' ? me : at[1] };
  });
}

export function checkInStart(state: CheckInState, holder: Holder): CheckInStart {
  const me = meOf(holder);
  const start: CheckInStart = {
    people: seeded(ARRIVED_BEFORE, me),
    phase: 'open',
    typed: '',
    walkIn: null,
    failed: null,
    offline: false,
    fresh: [],
    said: null,
    toast: null,
    loading: false,
    live: false,
    gone: null,
    signedOut: false,
  };
  const adaeze = PEOPLE[0]?.name ?? '';

  switch (state) {
    case 'searching':
      return { ...start, typed: 'okon ada' };
    case 'companions':
      return { ...start, typed: 'adewale' };
    case 'arrived':
      return {
        ...start,
        typed: 'okon ada',
        people: arrive(start.people, 'adaeze', NOW, me),
        said: CW.announced(adaeze, NOW),
      };
    case 'long_word':
      return {
        ...start,
        people: start.people.map((one) => (one.id === 'ngozi' ? { ...one, name: LONG_WORD } : one)),
        typed: LONG_WORD,
      };
    case 'undone':
      return {
        ...start,
        typed: 'tunde',
        toast: CW.undone,
        said: CW.undone,
        people: undo(start.people, 'tunde'),
      };
    case 'no_match':
      return { ...start, typed: 'Kunle Adeyemi' };
    case 'walk_in':
      return {
        ...start,
        typed: 'Kunle Adeyemi',
        walkIn: { name: 'Kunle Adeyemi', checked: false, same: null },
      };
    case 'walk_in_blank':
      return { ...start, typed: 'Kunle Adeyemi', walkIn: { name: '', checked: true, same: null } };
    case 'invalid_name':
      return {
        ...start,
        typed: 'Kunle Adeyemi',
        walkIn: { name: LONG_NAME, checked: true, same: null },
      };
    case 'walk_in_duplicate':
      return {
        ...start,
        typed: 'sade bello',
        walkIn: { name: 'Folasade Bello', checked: true, same: 'Folasade Bello' },
      };
    case 'not_recorded':
      return { ...start, failed: 'adaeze', said: CW.notRecorded };
    case 'live':
      return { ...start, live: true };
    case 'mixed_erased':
      return {
        ...start,
        people: erasedList([...start.people, WALKED_IN], ['bisi', 'kemi', WALKED_IN.id]),
      };
    case 'all_erased': {
      const everybody = [...start.people, WALKED_IN].map((one) => ({ ...one, by: null }));

      return {
        ...start,
        people: erasedList(
          everybody,
          everybody.map((one) => one.id),
        ),
      };
    }
    case 'before_open':
      return { ...start, phase: 'before', people: [...PEOPLE] };
    case 'loading':
      return { ...start, loading: true };
    case 'empty':
      return { ...start, people: [] };
    case 'empty_closed':
      return { ...start, people: [], phase: 'before' };
    case 'offline':
      return { ...start, offline: true, failed: 'adaeze', said: CW.notRecorded };
    case 'offline_back':
      return {
        ...start,
        people: seeded({ ...ARRIVED_BEFORE, ngozi: ['19:46', OTHER], emeka: ['19:47', OTHER] }, me),
        fresh: ['ngozi', 'emeka'],
      };
    case 'link_gone':
    case 'outside_window':
    case 'outside_window_ended':
    case 'level_view':
      return { ...start, gone: state };
    case 'not_signed_in':
      return { ...start, signedOut: true };
    default:
      return start;
  }
}

/** Where the top bar's back link goes: an address, never the browser's history, so a reload lands there too. */
export function backOf(holder: Holder): { to: string; words: string } {
  return holder === 'code'
    ? { to: '/demo/redeem?state=from-check-in', words: DOOR_EVENT }
    : { to: '/demo/check-in/shift', words: CW.backShift };
}

const at = (state: CheckInState, name: string, holder: Holder = 'shift'): DemoLink => ({
  to: `/demo/check-in?state=${state}${holder === 'code' ? '&holder=code' : ''}`,
  name,
});

export const CHECK_IN_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Reaching it',
    states: [
      { to: '/demo/check-in/shift', name: 'The shift page, Check-in under the clock card' },
      { to: '/demo/check-in/shift?level=view', name: 'The shift page at Can view: no Check-in' },
      {
        to: '/demo/check-in/shift?state=signed_out',
        name: 'The shift page after Sign out: Signed out. above the not-signed-in page',
      },
      {
        to: '/demo/check-in/shift?state=not_signed_in',
        name: 'The shift page not signed in, or reloaded after Sign out',
      },
      { to: '/demo/redeem?state=browser-in', name: 'You’re in, from a door code: Check-in first' },
      { to: '/demo/redeem?state=browser-in-view', name: 'You’re in at Can view: no Check-in' },
      { to: '/demo/redeem?state=from-check-in', name: 'You’re in, back from check-in' },
      at('not_signed_in', 'Not signed in: names nothing, Enter a door code'),
    ],
  },
  {
    name: 'The list',
    states: [
      at('list', 'The list, A to Z, back to Your shift'),
      at('list', 'The list from a door code: back to the event', 'code'),
      at('loading', 'Loading'),
      at('searching', 'Searching “okon ada”'),
      at('companions', 'A guest and a named companion, in seats 7 and 8 at Table 4'),
      at('arrived', 'Arrived, announced'),
      at('long_word', 'A name of one word wider than the row (sc-216306)'),
      {
        to: '/demo/check-in?state=list&lang=fr',
        name: 'The rows in French, the longest buttons; also lang=es and lang=pt (sc-216306)',
      },
      at('undone', 'Arrival undone'),
      at('not_recorded', 'Not recorded'),
      at('live', 'Another device’s arrival, not announced'),
      at(
        'mixed_erased',
        'A guest, their companion and a walk-in erased, the rest named (sc-212911)',
      ),
      at('all_erased', 'Everybody erased, and who recorded each arrival (sc-212911)'),
      at('empty', 'Nobody on the list yet'),
      { to: '/demo/check-in?state=list&seats=none', name: 'Nobody seated yet: no seat line' },
    ],
  },
  {
    name: 'Walk-ins',
    states: [
      at('no_match', 'No match, Add walk-in'),
      at('walk_in', 'Add walk-in: a sheet at the phone, a dialog at a desk'),
      at('walk_in_blank', 'Add walk-in, left blank'),
      at('invalid_name', 'Add walk-in, over 200 characters'),
      at('walk_in_duplicate', 'Add walk-in, already on the list'),
    ],
  },
  {
    name: 'Before, after and the connection',
    states: [
      at('before_open', 'Before check-in opens: search works'),
      at('empty_closed', 'Before check-in opens, nobody on the list'),
      at('offline', 'Offline: nothing queued'),
      {
        to: '/demo/check-in?state=offline&lang=fr',
        name: 'Offline in French: Try again goes under the words in a narrow window; also lang=es and lang=pt (sc-222104)',
      },
      at('offline_back', 'Back online: what landed meanwhile'),
    ],
  },
  {
    name: 'When access ends',
    states: [
      at('link_gone', 'The link was replaced or removed, or the event ended'),
      at('outside_window', 'Outside the link’s window, before'),
      at('outside_window_ended', 'Outside the link’s window, after'),
      at('level_view', 'The job changed to Can view: back on the shift page'),
    ],
  },
];
