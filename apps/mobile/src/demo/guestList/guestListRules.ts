import { compareGuestNames, formatDay, nameKey } from '@soirely/domain';

import { stageOf } from '../overviewStages/overviewStagesRules.ts';
import type { Told } from '../overviewStages/overviewStagesSample.ts';
import type { Return } from '../overviewStages/overviewStagesVisit.ts';

export type Reply = 'coming' | 'maybe' | 'noReply' | 'notComing';
export type GuestState = Reply | 'notYetInvited';
export type Standing = GuestState | 'held';

export interface Companion {
  id: string;
  name: string | null;
  allergies: readonly string[];
  away?: true;
}

export interface Guest {
  id: string;
  name: string;
  reply: Reply;
  invited: boolean;
  group: string | null;
  allergies: readonly string[];
  needs: readonly string[];
  companions: readonly Companion[];
  changed: boolean;
  /** Whether a yes is for the event's dates as they are now (sc-219127). Left out, it is. */
  dates?: 'agreed' | 'asked' | 'notAsked';
}

export const STATES: readonly GuestState[] = [
  'coming',
  'maybe',
  'noReply',
  'notComing',
  'notYetInvited',
];
export const REPLIES: readonly Reply[] = ['coming', 'maybe', 'noReply', 'notComing'];

export const CHOICES = [
  'changed',
  'all',
  'invited',
  'coming',
  'maybe',
  'noReply',
  'notComing',
  'notYetInvited',
  'walkIn',
  'held',
] as const;
export type Choice = (typeof CHOICES)[number];

/** A link writes a filter in small letters, as Events' own links do. */
export function choiceOf(value: string | undefined): Choice | null {
  return CHOICES.find((choice) => choice.toLowerCase() === value?.toLowerCase()) ?? null;
}

/** As the API's GuestStanding: nobody owes a reply until they are invited. */
export function stateOf(guest: Guest): GuestState {
  return !guest.invited && guest.reply === 'noReply' ? 'notYetInvited' : guest.reply;
}

/** A companion waits with their guest, and is Held until their guest is Coming, unless they were said not to come. */
export function standingOf(guest: Guest, companion?: Companion): Standing {
  const state = stateOf(guest);
  if (companion?.away === true) return 'notComing';

  return state === 'coming' || state === 'notYetInvited' ? state : 'held';
}

export function isHeldMatch(guest: Guest): boolean {
  return guest.companions.some((one) => standingOf(guest, one) === 'held');
}

export function byName(guests: readonly Guest[]): Guest[] {
  return guests
    .map((guest, at) => ({ guest, at }))
    .sort(
      (a, b) => compareGuestNames({ name: a.guest.name }, { name: b.guest.name }) || a.at - b.at,
    )
    .map(({ guest }) => guest);
}

export interface Totals {
  guests: number;
  people: number;
  notYetInvited: number;
}

export function totalsOf(guests: readonly Guest[]): Totals {
  return {
    guests: guests.length,
    people: guests.reduce((sum, guest) => sum + 1 + guest.companions.length, 0),
    notYetInvited: guests.filter((guest) => stateOf(guest) === 'notYetInvited').length,
  };
}

export function inChoice(guest: Guest, choice: Choice): boolean {
  if (choice === 'all') return true;
  if (choice === 'changed') return guest.changed;
  if (choice === 'held') return isHeldMatch(guest);
  const state = stateOf(guest);

  return choice === 'invited' ? state !== 'notYetInvited' : state === choice;
}

export type Counts = Record<Choice, number>;

export function countsOf(guests: readonly Guest[]): Counts {
  const counts = Object.fromEntries(CHOICES.map((choice) => [choice, 0])) as Counts;
  for (const guest of guests)
    for (const choice of CHOICES) if (inChoice(guest, choice)) counts[choice] += 1;

  return counts;
}

export interface MenuLine {
  choice: Choice;
  count: number;
  ruled: boolean;
}

/** The app lists Changed since you looked and Walk-in only while there is somebody in them, or while chosen. */
export function menuLines(counts: Counts, chosen: Choice = 'all'): MenuLine[] {
  const listed = CHOICES.filter(
    (choice) =>
      (choice !== 'changed' && choice !== 'walkIn') || counts[choice] > 0 || choice === chosen,
  );

  return listed.map((choice, at) => ({
    choice,
    count: counts[choice],
    ruled: choice === 'changed' || choice === 'invited' || listed[at + 1] === 'held',
  }));
}

export interface Found {
  guest: Guest;
  own: boolean;
  companions: readonly string[];
}

export function found(guest: Guest, typed: string): Found | null {
  const key = nameKey(typed);
  if (key === '') return { guest, own: true, companions: [] };
  const own = nameKey(guest.name).includes(key);
  const companions = guest.companions
    .filter((one) => one.name != null && nameKey(one.name).includes(key))
    .map((one) => one.id);

  return own || companions.length > 0 ? { guest, own, companions } : null;
}

/** The companions a row draws under its guest, or alone where only they were found, each with their own standing. */
export function companionStandings(row: Found): Standing[] {
  const { guest, own, companions } = row;

  return guest.companions
    .filter((one) => own || companions.includes(one.id))
    .map((one) => standingOf(guest, one));
}

export interface View {
  choice: Choice;
  typed: string;
  rows: readonly Found[];
  shown: number;
  narrowed: boolean;
}

export function viewOf(sorted: readonly Guest[], choice: Choice, typed: string): View {
  const rows = sorted
    .filter((guest) => inChoice(guest, choice))
    .map((guest) => found(guest, typed))
    .filter((one) => one != null);

  return {
    choice,
    typed,
    rows,
    shown: rows.length,
    narrowed: choice !== 'all' || typed.trim() !== '',
  };
}

export interface Clears {
  /** Clear filter beside the count. */
  filter: boolean;
  /** What the card clears where nobody matches. */
  card: 'search' | 'filter';
}

/** Each clears what it names and nothing else. With a filter alone and nobody in it, only the card clears it. */
export function clearsOf(view: View): Clears {
  const searched = view.typed.trim() !== '';

  return {
    filter: view.choice !== 'all' && (searched || view.shown > 0),
    card: searched ? 'search' : 'filter',
  };
}

export interface Section {
  state: GuestState;
  count: number;
  rows: readonly Found[];
}

const SECTIONED: readonly Choice[] = ['all', 'invited', 'held'];

/** A phone groups by reply while no search is typed and the filter keeps more than one reply; each heading counts the guests under it. */
export function sectionsOf(view: View): Section[] | null {
  if (view.typed.trim() !== '' || !SECTIONED.includes(view.choice)) return null;

  return STATES.map((state) => {
    const rows = view.rows.filter((row) => stateOf(row.guest) === state);

    return { state, count: rows.length, rows };
  }).filter((section) => section.rows.length > 0);
}

/** Beside an open guest the list has no sections to say it. */
export function rowSaysReply(view: View, beside = false): boolean {
  return (beside || sectionsOf(view) == null) && !STATES.some((state) => state === view.choice);
}

export function foldBase(row: Found, choice: Choice): boolean {
  return (
    (choice === 'held' && isHeldMatch(row.guest)) ||
    (choice === 'all' && row.own && row.companions.length > 0)
  );
}

/** What the member pressed wins; otherwise Held opens a fold, and so does a found companion with All chosen. */
export function foldOpen(
  row: Found,
  choice: Choice,
  pressed: ReadonlyMap<string, boolean>,
  inHand = false,
): boolean {
  return pressed.get(row.guest.id) ?? (inHand || foldBase(row, choice));
}

export function pressedAfterNarrowing(pressed: ReadonlyMap<string, boolean>): Map<string, boolean> {
  return new Map([...pressed].filter(([, open]) => open));
}

export interface Sending {
  member: boolean;
  event: boolean;
}

/** The reminder is for the whole No reply group, so a search hides it; nothing explains its absence. */
export function reminderCount(view: View, counts: Counts, sending: Sending): number | null {
  const offered =
    view.choice === 'noReply' &&
    view.typed.trim() === '' &&
    counts.noReply > 0 &&
    sending.member &&
    sending.event;

  return offered ? counts.noReply : null;
}

export interface NotReplied {
  havent: number;
  haventGuests: number;
  haventCompanions: number;
}

/** Everybody the No reply group is waiting for, a companion held behind such a guest included. The reminder goes to the guests alone. */
export function notRepliedOf(view: View, guests: readonly Guest[]): NotReplied | null {
  if (view.choice !== 'noReply' || view.typed.trim() !== '') return null;
  const waiting = guests.filter((guest) => inChoice(guest, 'noReply'));
  if (waiting.length === 0) return null;
  const haventCompanions = waiting.reduce(
    (sum, guest) =>
      sum + guest.companions.filter((one) => standingOf(guest, one) === 'held').length,
    0,
  );

  return {
    havent: waiting.length + haventCompanions,
    haventGuests: waiting.length,
    haventCompanions,
  };
}

export function allergicCompanions(guest: Guest): number {
  return guest.companions.filter((one) => one.allergies.length > 0).length;
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/u);
  const first = words[0]?.match(/\p{L}/u)?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.match(/\p{L}/u)?.[0] ?? '') : '';

  return (first + last).toLocaleUpperCase();
}

export type Stage = 'planning' | 'draft' | 'day';
export type Member = 'manager' | 'noMessages' | 'viewer';

export interface Capabilities {
  adds: boolean;
  readsNeeds: boolean;
  folds: boolean;
  sending: Sending;
}

export function capabilitiesOf(member: Member, stage: Stage): Capabilities {
  return {
    adds: member !== 'viewer',
    readsNeeds: member !== 'viewer',
    folds: stage !== 'draft',
    sending: { member: member === 'manager', event: stage !== 'draft' },
  };
}

export function asDraft(guests: readonly Guest[]): Guest[] {
  return guests.map((guest) => ({
    ...guest,
    reply: 'noReply',
    invited: false,
    changed: false,
    allergies: [],
    needs: [],
    companions: guest.companions.map((one) => ({ ...one, name: null, allergies: [] })),
  }));
}

export function withAllInvited(guests: readonly Guest[]): Guest[] {
  return guests.map((guest) => (guest.invited ? guest : { ...guest, invited: true }));
}

export const STATE_KEYS = [
  'top',
  'scrolled',
  'scrolledClosed',
  'end',
  'between',
  'found',
  'companion',
  'filter',
  'filterChosen',
  'held',
  'noReply',
  'noReplyPlain',
  'noReplySearch',
  'noMatch',
  'noMatchBoth',
  'noMatchFilter',
  'empty',
  'draft',
  'draftAsked',
  'draftAskedEnd',
  'draftAsked200',
  'draftAsked200End',
  'day',
  'offline',
  'offlineEarlier',
  'offlineNoMatch',
  'offlineEmpty',
  'offlineEmptyView',
  'remindOffline',
  'remindReturns',
  'remindFails',
  'loading',
  'refreshing',
  'readFailed',
  'changedFailed',
  'changedFailedTwice',
  'view',
  'large',
  'largeLater',
  'guest',
  'guestFiltered',
  'guestSearched',
  'guestNobody',
  'fromCompanion',
  'allInvited',
  'sameName',
  'newDates',
  'newDatesAnswer',
  'newDatesMany',
  'newDatesAll',
  'newDatesNobody',
  'newDatesOneDay',
  'newDatesNotAsked',
  'newDatesOther',
  'newDatesViewer',
  'newDatesLoading',
  'newDatesFailed',
  'newDatesLarge',
] as const;
export type StateKey = (typeof STATE_KEYS)[number];

export function stateKeyOf(value: string | undefined): StateKey {
  return STATE_KEYS.find((key) => key === value) ?? 'top';
}

export function stateHref(state: StateKey): string {
  return `/demo/guest-list?state=${state}`;
}

/** The first read of the list. Once it has answered, a later one that fails leaves the list standing. */
export type Read = 'loading' | 'failed' | 'read';

/** How a list stands once the event's dates have moved (sc-219127). */
export type StartDates =
  'asked' | 'answer' | 'many' | 'all' | 'nobody' | 'oneDay' | 'notAsked' | 'other';

export interface Start {
  stage: Stage;
  member: Member;
  choice: Choice;
  typed: string;
  empty: boolean;
  allInvited: boolean;
  read: Read;
  refreshing: boolean;
  /** How many reads of what changed fail, the one already made included. */
  changedFails: number;
  offlineAsOf: string | null;
  returns?: Return;
  menuOpen: boolean;
  at: string | null;
  atEnd: boolean;
  opened: readonly string[];
  guest: string | null;
  companion: string | null;
  largerText: boolean;
  /** Make live's question open, on a phone in a 360 by 640 window at twice the text where it is `small`. */
  asks?: { atEnd: boolean; small: boolean };
  dates?: StartDates;
}

const START: Start = {
  stage: 'planning',
  member: 'manager',
  choice: 'all',
  typed: '',
  empty: false,
  allInvited: false,
  read: 'read',
  refreshing: false,
  changedFails: 0,
  offlineAsOf: null,
  menuOpen: false,
  at: null,
  atEnd: false,
  opened: [],
  guest: null,
  companion: null,
  largerText: false,
};

function remindedOffline(alone: boolean, fails: number): Start {
  const returns = { alone, fails, replied: 'Habib Rahman' };

  return { ...START, choice: 'noReply', offlineAsOf: '09:36', returns };
}

export const STARTS: Record<StateKey, Start> = {
  top: START,
  scrolled: { ...START, at: 'Ifeanyi Obi', opened: ['Inês Duarte', 'Jamal Idris'] },
  scrolledClosed: { ...START, at: 'Adebayo Ogunlesi' },
  end: { ...START, atEnd: true },
  between: {
    ...START,
    at: 'Zainab Bello',
    opened: ['Chief Mrs Folasade Okonkwo-Williams'],
  },
  found: { ...START, typed: 'nwosu' },
  companion: { ...START, typed: 'adanna' },
  filter: { ...START, menuOpen: true },
  filterChosen: { ...START, choice: 'noReply', menuOpen: true },
  held: { ...START, choice: 'held' },
  noReply: { ...START, choice: 'noReply' },
  noReplyPlain: { ...START, choice: 'noReply', member: 'noMessages' },
  noReplySearch: { ...START, choice: 'noReply', typed: 'nwosu' },
  noMatch: { ...START, typed: 'okonkwo-smith' },
  noMatchBoth: { ...START, choice: 'noReply', typed: 'okonkwo-smith' },
  noMatchFilter: { ...START, choice: 'walkIn' },
  empty: { ...START, empty: true },
  draft: { ...START, stage: 'draft' },
  draftAsked: { ...START, stage: 'draft', asks: { atEnd: false, small: false } },
  draftAskedEnd: { ...START, stage: 'draft', asks: { atEnd: true, small: false } },
  draftAsked200: { ...START, stage: 'draft', asks: { atEnd: false, small: true } },
  draftAsked200End: { ...START, stage: 'draft', asks: { atEnd: true, small: true } },
  day: { ...START, stage: 'day' },
  offline: { ...START, offlineAsOf: '09:36' },
  offlineEarlier: { ...START, offlineAsOf: '2026-10-23T23:58' },
  offlineNoMatch: { ...START, offlineAsOf: '09:36', typed: 'okonkwo-smith' },
  offlineEmpty: { ...START, offlineAsOf: '09:36', empty: true },
  offlineEmptyView: { ...START, offlineAsOf: '09:36', empty: true, member: 'viewer' },
  remindOffline: remindedOffline(false, 0),
  remindReturns: remindedOffline(true, 0),
  remindFails: remindedOffline(false, 1),
  loading: { ...START, read: 'loading' },
  refreshing: { ...START, refreshing: true },
  readFailed: { ...START, read: 'failed' },
  changedFailed: { ...START, changedFails: 1 },
  changedFailedTwice: { ...START, changedFails: 2 },
  view: { ...START, member: 'viewer' },
  large: { ...START, largerText: true },
  largeLater: { ...START, largerText: true, at: 'Kelechi Nwosu', opened: ['Kelechi Nwosu'] },
  guest: {
    ...START,
    at: 'Ifeanyi Obi',
    guest: 'Inês Duarte',
    opened: ['Inês Duarte', 'Jamal Idris'],
  },
  guestFiltered: { ...START, guest: 'Inês Duarte', choice: 'noReply' },
  guestSearched: { ...START, guest: 'Inês Duarte', typed: 'nwosu' },
  guestNobody: { ...START, guest: 'Inês Duarte', typed: 'okonkwo-smith' },
  fromCompanion: { ...START, typed: 'adanna', guest: 'Dr Emeka Nwosu', companion: 'Adanna Nwosu' },
  allInvited: { ...START, allInvited: true },
  sameName: { ...START, typed: 'tunde bakare' },
  newDates: { ...START, dates: 'asked' },
  newDatesAnswer: { ...START, dates: 'answer' },
  newDatesMany: { ...START, dates: 'many' },
  newDatesAll: { ...START, dates: 'all' },
  newDatesNobody: { ...START, dates: 'nobody' },
  newDatesOneDay: { ...START, dates: 'oneDay' },
  newDatesNotAsked: { ...START, dates: 'notAsked' },
  newDatesOther: { ...START, dates: 'other' },
  newDatesViewer: { ...START, dates: 'asked', member: 'viewer' },
  newDatesLoading: { ...START, dates: 'asked', read: 'loading' },
  newDatesFailed: { ...START, dates: 'asked', read: 'failed' },
  newDatesLarge: { ...START, dates: 'many', largerText: true },
};

/** A read made today has its hour alone. */
export const onEarlierDay = (asOf: string): boolean => asOf.includes('T');

export function hourOf(asOf: string): string {
  return asOf.slice(-'09:36'.length);
}

/** When a page offline was last read: its hour, and its day with it where that was an earlier one. */
export function readAt(asOf: string): string {
  return onEarlierDay(asOf) ? `${formatDay(asOf, 'en-GB')} at ${hourOf(asOf)}` : asOf;
}

/** An event's own list, for who the visit's reader is there and at the stage the event is in. */
export function startFor({ event, now, reader, offlineAsOf, largerText }: Told): Start {
  const at = stageOf({ draft: event.status === 'draft', ...event }, now);

  return {
    ...START,
    stage: at === 'setup' ? 'draft' : at === 'day' ? 'day' : 'planning',
    member: !reader.edits ? 'viewer' : reader.messages ? 'manager' : 'noMessages',
    offlineAsOf,
    largerText,
  };
}

/** Where an event's list was left. */
export interface ListPlace {
  choice: Choice;
  typed: string;
  pressed: ReadonlyMap<string, boolean>;
  /** The guest at its top, or null for the list's own top. */
  at: string | null;
}

/** A link that names a filter opens the list on it from its top; any other opens the list as it was left. */
export function placeFor(left: ListPlace | null, filter: Choice | null): ListPlace | null {
  return filter == null ? left : { choice: filter, typed: '', pressed: new Map(), at: null };
}

export type Layout = 'phone' | 'portrait' | 'landscape';

const FIRST_FOLD = ['Adebayo Ogunlesi'];

const ON_TABLET: Partial<Record<StateKey, Start>> = {
  top: { ...STARTS.top, opened: FIRST_FOLD },
  filter: { ...STARTS.filter, opened: FIRST_FOLD },
  day: { ...STARTS.day, opened: FIRST_FOLD },
  offline: { ...STARTS.offline, opened: FIRST_FOLD },
  view: { ...STARTS.view, opened: FIRST_FOLD },
  large: { ...STARTS.large, opened: FIRST_FOLD },
  scrolled: { ...STARTS.scrolled, opened: ['Inês Duarte'] },
  scrolledClosed: { ...STARTS.scrolledClosed, at: 'Adaora Nnamdi', opened: FIRST_FOLD },
  guest: { ...STARTS.guest, opened: [] },
};

const ON_ITS_SIDE: Partial<Record<StateKey, Start>> = {
  ...ON_TABLET,
  fromCompanion: { ...STARTS.fromCompanion, typed: '', at: 'Bisi Adewale' },
};

export function startOf(state: StateKey, layout: Layout): Start {
  const drawn = layout === 'phone' ? {} : layout === 'portrait' ? ON_TABLET : ON_ITS_SIDE;

  return drawn[state] ?? STARTS[state];
}

export function rowAt(view: View, name: string | null): number | null {
  if (name == null) return null;
  const at = view.rows.findIndex((row) => row.guest.name === name);

  return at < 0 ? null : at;
}

export function rowOf(view: View, guest: string | null): number | null {
  const at = view.rows.findIndex((row) => row.guest.id === guest);

  return at < 0 ? null : at;
}

/** Where a drawn row lies in the list's content. */
export interface Laid {
  top: number;
  tall: number;
}

export function rowAtLine(laid: ReadonlyMap<number, Laid>, line: number): number | null {
  for (const [index, { top, tall }] of laid)
    if (top <= line + 1 && top + tall > line + 1) return index;

  return null;
}
