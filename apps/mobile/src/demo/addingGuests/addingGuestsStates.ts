import { MOST_PICKED, type PickedPerson } from '@soirely/domain';

import type { GuestDraft } from '../addGuest/guestFormRules.ts';
import {
  type Start as ListStart,
  type StateKey as ListState,
} from '../guestList/guestListRules.ts';
import type { FullEvent } from './addingGuestsNaming.ts';
import type { Part } from './addingGuestsRest.ts';
import type { Reply, Row, Trouble } from './addingGuestsRules.ts';
import {
  CHECKED_AT,
  MANY,
  MANY_FIXED,
  MANY_NEW,
  ONLY_ADANNA,
  ONLY_FUNMI,
  ONLY_KWAME,
  PASTED_FIVE,
  PASTED_ONE,
  PASTED_SIX,
  PASTED_TWELVE,
  PAST,
  SAME_NAME,
  SIX,
  SIX_FIXED,
  TURNS,
  TWICE_AND_ONE,
} from './addingGuestsSample.ts';
import { DAYS, DAY_KEYS, type DayKey, zoneOf } from './addingGuestsDays.ts';
import type { Asked } from './addingGuestsUnsure.ts';
import { UNSURE, UNSURE_BEFORE, UNSURE_KELECHI, UNSURE_PASTED } from './unsureSaves.ts';

export const STATE_KEYS = [
  'top',
  'scrolled',
  'between',
  'search',
  'filter',
  'empty',
  'view',
  'form',
  'older-android',
  'older-android-empty',
  'refused',
  'refused-empty',
  'picker',
  'choose-people',
  'review',
  'opened',
  'number',
  'to-fix',
  'many',
  'removed',
  'leave',
  'adding',
  'failed',
  'offline',
  'added',
  'included',
  'same-name',
  'nobody',
  'pick-again',
  'unconfirmed',
  'no-retry',
  'leave-unconfirmed',
  'pasted-unconfirmed',
  'companion',
  'guest-and-companion',
  'number-typed',
  'leave-no-retry',
  'pasted',
  'pasted-no-retry',
  'pasted-leave-unconfirmed',
  'pasted-leave-no-retry',
  'still-running',
  'one-to-fix',
  'pasted-to-fix',
  'undo',
  'undo-last',
  'undo-row',
  'undo-same-name',
  'undo-pasted',
  'undo-pasted-last',
  'many-fixed',
  'many-late',
  'many-unconfirmed',
  'many-no-retry',
  'leave-many-unconfirmed',
  'leave-many-no-retry',
  'leave-one-waiting',
  'leave-none-waiting',
  'leave-late',
  'rest',
  'rest-all-in',
  'next',
  'leave-next',
  'pick-501',
  'no-room',
  'not-added',
  'room-fits',
  'no-room-billing',
  'no-room-raised',
  'no-room-ceiling',
  'room-taken',
  'unsure',
  'unsure-checked',
  'unsure-checking',
  'unsure-saved',
  'unsure-refused',
  'unsure-refused-gone',
  'unsure-pasted',
  'unsure-two',
  'unsure-empty',
  'unsure-past',
  'unsure-past-one',
  'unsure-guest-and-list',
  'unsure-guest-and-list-past',
  'unsure-empty-guest-and-list',
  'unsure-empty-guest-and-list-past',
  'unsure-empty-past-one',
  'unsure-next-day',
  'unsure-day-passes',
  'unsure-matching',
  'unsure-matching-past',
  'unsure-past-offline',
  ...DAY_KEYS,
] as const;
export type StateKey = (typeof STATE_KEYS)[number];

export function stateKeyOf(value: string | undefined): StateKey {
  return STATE_KEYS.find((key) => key === value) ?? 'top';
}

export function stateHref(state: StateKey): string {
  return `/demo/adding-guests?state=${state}`;
}

export type Source = 'contacts' | 'pasted';
export type Over = 'picker' | 'number' | 'leave' | null;

export interface ReviewStart {
  source: Source;
  people: readonly PickedPerson[];
  /** Where in the pick the review starts, everybody before it added. */
  from: number;
  text: string;
  /** Changes made to a row by its place, before the review is first seen. */
  rows: Readonly<Record<number, Partial<Omit<Row, 'key'>>>>;
  /** The place of a row removed as the review opens, with the way to have it back. */
  removes: number | null;
  /** The row the review opens at on a phone, counted from one. */
  phoneAt: number | null;
  padAt: number | null;
  tried: boolean;
  over: Over;
  /** The number ticked in Choose a number, as against the one the row holds. */
  ticked: number | null;
  trouble: Trouble | null;
  saving: 'adding' | 'retry' | 'noRetry' | null;
  replies: readonly Reply[];
  /** How long after nobody could confirm the first save its own answer comes, that it was made. */
  late: number | null;
}

/** A save left without an answer, and what asking about it comes back with. */
export interface UnsureStart extends Asked {
  source: Source;
  text: string;
  /** Who was picked from contacts, where they are not the six of every other link. */
  people?: readonly PickedPerson[];
  /** Whether the app still holds its rows. */
  held: boolean;
}

export interface UnsureGuestStart extends Asked {
  draft: GuestDraft;
  /** The app was opened again since, and holds no name. */
  reopened?: boolean;
}

/** A minute that comes while the list is open, so long after it opens. */
export interface Passes {
  after: number;
  now: string;
}

export interface AddingStart {
  /** The wedding every other link opens, or an event nearly as full as it can be. */
  event: 'wedding' | FullEvent;
  /** The event's own, where it is not in London. */
  timeZone: string | null;
  /** The minute the link stands at, where it is not the event's own. */
  now: string | null;
  passes: readonly Passes[];
  /** Somebody else adds a guest while the first save is on its way. */
  taken: boolean;
  list: ListState;
  listStart: Partial<ListStart>;
  at: 'list' | 'form' | 'choose' | 'review';
  /** Android 16 or earlier, where Soirely reads the contacts itself and says so first. */
  readsContacts: boolean;
  refused: boolean;
  picking: boolean;
  /** A pick whose first reviews are saved: the list has everybody before this place in it. */
  picked: Part | null;
  unsure: readonly (UnsureStart | UnsureGuestStart)[];
  funmi: boolean;
  review: ReviewStart | null;
}

const LIST: AddingStart = {
  event: 'wedding',
  timeZone: null,
  now: null,
  passes: [],
  taken: false,
  list: 'top',
  listStart: {},
  at: 'list',
  readsContacts: false,
  refused: false,
  picking: false,
  picked: null,
  unsure: [],
  funmi: false,
  review: null,
};

const REVIEW: ReviewStart = {
  source: 'contacts',
  people: SIX,
  from: 0,
  text: '',
  rows: {},
  removes: null,
  phoneAt: null,
  padAt: null,
  tried: false,
  over: null,
  ticked: null,
  trouble: null,
  saving: null,
  replies: ['saved'],
  late: null,
};

const BIMPE = 0;
const KOFI = 1;
const HANNAH = 2;
const KWAME = 3;
const MARIAM = 4;
const NKECHI = 4;
const NAMELESS = 5;
const SADE = 5;

const FIXED: ReviewStart = { ...REVIEW, people: SIX_FIXED };
const NEXT: ReviewStart = { ...REVIEW, people: MANY_FIXED, from: 250 };
const FIRST_OF_MANY: ReviewStart = { ...REVIEW, people: MANY_FIXED, saving: 'retry' };
const LEAVING_MANY: ReviewStart = { ...FIRST_OF_MANY, over: 'leave' };
const PAST_PASTED: UnsureStart = { ...UNSURE_PASTED, text: PASTED_TWELVE, sentAt: PAST.pasted };
const PAST_CONTACTS: UnsureStart = { ...UNSURE, sentAt: PAST.sent };
const PAST_BEFORE: UnsureStart = { ...UNSURE_BEFORE, sentAt: PAST.before };
const PAST_KELECHI: UnsureGuestStart = { ...UNSURE_KELECHI, sentAt: PAST.sent };
const NAMING: Partial<AddingStart> = { event: 'naming' };
const EIGHT: ReviewStart = { ...FIXED, rows: { [KWAME]: { anyway: true } }, replies: [] };
const SEVEN: ReviewStart = { ...EIGHT, rows: { ...EIGHT.rows, [BIMPE]: { places: 1 } } };
const PASTED: ReviewStart = { ...REVIEW, source: 'pasted', people: [], text: PASTED_FIVE };

function reviewing(review: ReviewStart, more: Partial<AddingStart> = {}): AddingStart {
  return { ...LIST, at: 'review', review, ...more };
}

export const REVIEW_OF_SIX: ReviewStart = REVIEW;

const DAY_STARTS = Object.fromEntries(
  DAY_KEYS.map((key): [DayKey, AddingStart] => [
    key,
    { ...LIST, ...DAYS[key], timeZone: zoneOf(key) },
  ]),
) as Record<DayKey, AddingStart>;

export const STARTS: Record<StateKey, AddingStart> = {
  ...DAY_STARTS,
  top: LIST,
  scrolled: { ...LIST, list: 'scrolled' },
  between: { ...LIST, list: 'between' },
  search: { ...LIST, list: 'noMatch', listStart: { typed: 'weber' } },
  filter: { ...LIST, list: 'filter' },
  empty: { ...LIST, list: 'empty' },
  view: { ...LIST, list: 'view' },
  form: { ...LIST, at: 'form' },
  'older-android': { ...LIST, at: 'form', readsContacts: true },
  'older-android-empty': { ...LIST, list: 'empty', readsContacts: true },
  refused: { ...LIST, at: 'form', readsContacts: true, refused: true },
  'refused-empty': { ...LIST, list: 'empty', readsContacts: true, refused: true },
  picker: { ...LIST, at: 'form', picking: true },
  'choose-people': { ...LIST, at: 'choose', readsContacts: true },
  review: reviewing(REVIEW),
  opened: reviewing({ ...REVIEW, rows: { [KOFI]: { open: true } }, phoneAt: 1 }),
  number: reviewing({
    ...REVIEW,
    rows: { [KOFI]: { open: true } },
    phoneAt: 2,
    over: 'number',
    ticked: 1,
  }),
  'to-fix': reviewing({ ...REVIEW, tried: true, phoneAt: 3, padAt: 3 }),
  many: reviewing({ ...REVIEW, people: MANY }),
  removed: reviewing({ ...REVIEW, people: [] }),
  leave: reviewing({ ...REVIEW, over: 'leave' }),
  adding: reviewing({ ...FIXED, saving: 'adding' }),
  failed: reviewing({ ...FIXED, trouble: 'refused' }),
  offline: reviewing({ ...FIXED, trouble: 'offline' }),
  added: { ...LIST, picked: { people: SIX_FIXED, from: SIX_FIXED.length } },
  included: reviewing({ ...FIXED, rows: { [KWAME]: { anyway: true } } }),
  'same-name': reviewing({ ...REVIEW, people: SAME_NAME }),
  nobody: reviewing({ ...REVIEW, people: ONLY_KWAME }),
  'pick-again': reviewing({ ...REVIEW, people: [], over: 'picker' }),
  unconfirmed: reviewing({ ...FIXED, saving: 'retry' }),
  'no-retry': reviewing({ ...FIXED, saving: 'noRetry' }),
  'leave-unconfirmed': reviewing({ ...FIXED, saving: 'retry', over: 'leave' }),
  'pasted-unconfirmed': reviewing({ ...PASTED, saving: 'retry' }),
  companion: reviewing({ ...REVIEW, people: ONLY_ADANNA }),
  'guest-and-companion': reviewing({ ...REVIEW, people: ONLY_FUNMI }, { funmi: true }),
  'number-typed': reviewing({
    ...REVIEW,
    rows: { [KOFI]: { open: true, number: '24 412 8891' } },
    phoneAt: 2,
    over: 'number',
  }),
  'leave-no-retry': reviewing({ ...FIXED, saving: 'noRetry', over: 'leave' }),
  pasted: reviewing({ ...PASTED, text: PASTED_SIX }),
  'pasted-no-retry': reviewing({ ...PASTED, saving: 'noRetry' }),
  'pasted-leave-unconfirmed': reviewing({ ...PASTED, saving: 'retry', over: 'leave' }),
  'pasted-leave-no-retry': reviewing({ ...PASTED, saving: 'noRetry', over: 'leave' }),
  'still-running': reviewing({ ...FIXED, saving: 'retry', replies: ['running', 'saved'] }),
  'one-to-fix': reviewing({
    ...REVIEW,
    rows: { [MARIAM]: { email: '' }, [NAMELESS]: { name: 'Grace Thompson' } },
    tried: true,
    phoneAt: 3,
    padAt: 3,
  }),
  'pasted-to-fix': reviewing({
    ...PASTED,
    text: PASTED_SIX,
    rows: {
      [HANNAH]: { number: '151 496', open: true },
      [NKECHI]: { number: '161 496', open: true },
      [SADE]: { number: '141 496', open: true },
    },
    tried: true,
    phoneAt: 3,
    padAt: 3,
  }),
  undo: reviewing({ ...REVIEW, removes: KOFI }),
  'undo-last': reviewing({ ...REVIEW, people: ONLY_KWAME, removes: 0 }),
  'undo-row': reviewing({ ...REVIEW, removes: NAMELESS, phoneAt: 5, padAt: 5 }),
  'undo-same-name': reviewing({ ...REVIEW, people: SAME_NAME, removes: 1 }),
  'undo-pasted': reviewing({ ...PASTED, text: PASTED_SIX, removes: KOFI }),
  'undo-pasted-last': reviewing({ ...PASTED, text: PASTED_ONE, removes: 0 }),
  'many-fixed': reviewing({ ...REVIEW, people: MANY_FIXED }),
  'many-late': reviewing({
    ...REVIEW,
    people: MANY_FIXED,
    replies: ['lost', 'spent'],
    late: 20_000,
  }),
  'many-unconfirmed': reviewing(FIRST_OF_MANY),
  'many-no-retry': reviewing({ ...FIRST_OF_MANY, saving: 'noRetry' }),
  'leave-many-unconfirmed': reviewing(LEAVING_MANY),
  'leave-many-no-retry': reviewing({ ...LEAVING_MANY, saving: 'noRetry' }),
  'leave-one-waiting': reviewing({
    ...LEAVING_MANY,
    people: MANY_FIXED.slice(0, MOST_PICKED + 1),
  }),
  'leave-none-waiting': reviewing({ ...LEAVING_MANY, people: MANY_FIXED.slice(0, MOST_PICKED) }),
  'leave-late': reviewing({ ...LEAVING_MANY, late: 12_000 }),
  rest: { ...LIST, picked: { people: MANY_FIXED, from: 250 } },
  'rest-all-in': { ...LIST, picked: { people: MANY_NEW, from: 250 } },
  next: reviewing(NEXT),
  'leave-next': reviewing({ ...NEXT, over: 'leave' }),
  'pick-501': reviewing({ ...REVIEW, people: TWICE_AND_ONE, from: 250 }),
  'no-room': reviewing(EIGHT, NAMING),
  'not-added': reviewing({ ...EIGHT, trouble: 'noRoom' }, NAMING),
  'room-fits': reviewing(SEVEN, NAMING),
  'no-room-billing': reviewing(EIGHT, { event: 'billing' }),
  'no-room-raised': reviewing(EIGHT, { event: 'raised' }),
  'no-room-ceiling': reviewing(EIGHT, { event: 'ceiling' }),
  'room-taken': reviewing(SEVEN, { ...NAMING, taken: true }),
  unsure: { ...LIST, unsure: [UNSURE] },
  'unsure-checked': { ...LIST, unsure: [{ ...UNSURE, checkedAt: CHECKED_AT, answers: ['saved'] }] },
  'unsure-checking': { ...LIST, unsure: [{ ...UNSURE, stands: 'checking' }] },
  'unsure-saved': { ...LIST, unsure: [{ ...UNSURE, answers: ['saved'] }] },
  'unsure-refused': { ...LIST, unsure: [{ ...UNSURE, stands: 'notSaved' }] },
  'unsure-refused-gone': { ...LIST, unsure: [{ ...UNSURE, stands: 'notSaved', held: false }] },
  'unsure-pasted': { ...LIST, unsure: [UNSURE_PASTED] },
  'unsure-two': { ...LIST, unsure: [UNSURE, UNSURE_PASTED] },
  'unsure-empty': { ...LIST, list: 'empty', unsure: [UNSURE] },
  'unsure-past': { ...LIST, unsure: [PAST_PASTED, PAST_CONTACTS] },
  'unsure-past-one': { ...LIST, unsure: [PAST_CONTACTS] },
  'unsure-guest-and-list': { ...LIST, unsure: [UNSURE_KELECHI, UNSURE_BEFORE] },
  'unsure-guest-and-list-past': { ...LIST, unsure: [PAST_KELECHI, PAST_BEFORE] },
  'unsure-empty-guest-and-list': {
    ...LIST,
    list: 'empty',
    unsure: [UNSURE_KELECHI, UNSURE_BEFORE],
  },
  'unsure-empty-guest-and-list-past': {
    ...LIST,
    list: 'empty',
    unsure: [PAST_KELECHI, PAST_BEFORE],
  },
  'unsure-empty-past-one': { ...LIST, list: 'empty', unsure: [PAST_BEFORE] },
  'unsure-next-day': { ...LIST, now: TURNS.between, unsure: [PAST_KELECHI, PAST_BEFORE] },
  'unsure-day-passes': {
    ...LIST,
    now: TURNS.first,
    passes: [
      { after: 8_000, now: TURNS.between },
      { after: 20_000, now: TURNS.after },
    ],
    unsure: [PAST_KELECHI, { ...PAST_BEFORE, stands: 'checking' }],
  },
  'unsure-matching': { ...LIST, unsure: [UNSURE_BEFORE, UNSURE_BEFORE] },
  'unsure-matching-past': { ...LIST, unsure: [PAST_BEFORE, PAST_BEFORE] },
  'unsure-past-offline': { ...LIST, list: 'offline', unsure: [PAST_PASTED, PAST_CONTACTS] },
};
