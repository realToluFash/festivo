import type { GuestDetails } from '@soirely/api-client';

import type { EditStart } from '../editGuest/editGuestStates.ts';
import type { Start } from '../guestList/guestListRules.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { type Phase, type Seat, type Stands, sinceStart } from './guestPageRules.ts';
import {
  ADDED,
  ABIMBOLA,
  AFTER_CLOSE,
  BISI,
  CAMILLE,
  EMEKA,
  FEMI,
  FOLASADE,
  HOST,
  INES,
  JAMAL,
  ON_THE_DAY,
  REPLY_BY,
  SOPHIE,
  TODAY,
  repliedByPhone,
  notReplied,
  repliesNotComing,
  withAnotherPlace,
} from './guestPageSample.ts';
import type { StateKey as WriteState } from '../writeToGuests/writeStates.ts';
import type { RecordStart } from './recordRules.ts';

export const STATE_KEYS = [
  'top',
  'further-down',
  'menu',
  'no-reply',
  'no-reply-menu',
  'from-companion',
  'from-another-companion',
  'not-invited',
  'not-sure',
  'link-reported',
  'replace-link',
  'link-replaced',
  'replies-closed',
  'reply-reopened',
  'view',
  'message-only',
  'loading',
  'load-failed',
  'not-found',
  'offline',
  'saved',
  'not-saved',
  'not-saved-no-retry',
  'paused',
  'larger-text',
  'larger-text-long-name',
  'larger-text-menu',
  'reply-by-phone',
  'asked-again',
  'asked-again-sent',
  'not-asked-again',
  'email-not-delivered',
  'not-coming',
  'closed-change',
  'household',
  'seated',
  'not-replaced',
  'draft',
  'closed-view',
  'record-reply',
  'mark-invited',
  'agree',
  'tell',
  'tell-left',
  'not-replaced-offline',
  'link-kept',
  'link-kept-view',
  'link-changed',
  'link-kept-draft',
  'try-link-kept',
  'try-link-kept-view',
  'try-link-changed',
  'record-answer-needed',
  'record-all-answered',
  'record-not-chosen',
  'record-place-refused',
  'record-alone',
  'record-place-unnamed',
  'record-two-unnamed',
  'record-household',
  'record-they-replied',
  'day-not-seated',
  'day-seated',
  'day-no-reply',
  'day-not-coming',
  'reminder',
  'reminder-long-name',
  'reminder-long-message',
] as const;
export type StateKey = (typeof STATE_KEYS)[number];

export function stateKeyOf(value: string | undefined): StateKey {
  return STATE_KEYS.find((key) => key === value) ?? 'top';
}

export function stateHref(state: StateKey): string {
  return `/demo/guest-page?state=${state}`;
}

export type Member = 'manager' | 'messages' | 'viewer';
export type Read = 'read' | 'loading' | 'failed' | 'gone';
export type Over =
  'menu' | 'replace' | 'record' | 'mark' | 'agree' | 'tell' | 'edit' | 'seat' | 'conversation';
export type Said =
  | 'saved'
  | 'recorded'
  | 'linkReplaced'
  | 'unmarked'
  | 'unmarkFailed'
  | 'notReplaced'
  | 'notReplacedOffline'
  | 'linkKept'
  | 'linkChanged'
  | 'notReopened'
  | 'notCopied'
  | 'offline';

/** What the page finds of a link that could not be replaced, once it is read again. */
export type Found = 'sameLink' | 'mayOnlyView' | 'newLink';

export interface PageStart {
  guest: string;
  companion: number | null;
  /** The list's first row, where the page is beside it or goes back to it. */
  at: string;
  member: Member;
  phase: Phase;
  closed: boolean;
  /** When the page is read, where that is not the boards' own day. */
  clock: string | null;
  read: Read;
  reported: boolean;
  offlineAsOf: string | null;
  /** How many reads fail before it is found. */
  again: { finds: Found; fails: number; done: boolean } | null;
  over: Over | null;
  said: Said | null;
  further: boolean;
  largerText: boolean;
  told: (guest: GuestDetails) => GuestDetails;
  seat: Seat | null;
  record: RecordStart;
  /** What reaches their record while Record a reply is open. */
  arrives: ((guest: GuestDetails) => GuestDetails) | null;
  /** Send reminder is open over it, with that state’s words typed. */
  reminds: WriteState | null;
  /** How Edit opens, where the link opens it. */
  edit: EditStart | null;
}

const AT: Readonly<Record<string, string>> = {
  [INES]: 'Ifeanyi Obi',
  [EMEKA]: BISI,
  [JAMAL]: 'Ifeanyi Obi',
  [BISI]: 'Ayo Balogun',
  [FOLASADE]: BISI,
  [CAMILLE]: 'Ayo Balogun',
  [SOPHIE]: 'Sola Obaseki',
  'Isabel Carvalho': 'Ifeanyi Obi',
};

/** One guest’s page as a link opens it. */
export function pageOf(guest: string, part: Partial<PageStart> = {}): PageStart {
  return {
    guest,
    companion: null,
    at: AT[guest] ?? guest,
    member: 'manager',
    phase: 'live',
    closed: false,
    clock: null,
    read: 'read',
    reported: false,
    offlineAsOf: null,
    again: null,
    over: null,
    said: null,
    further: false,
    largerText: false,
    told: (told) => told,
    seat: null,
    record: {},
    arrives: null,
    reminds: null,
    edit: null,
    ...part,
  };
}

const on = pageOf;

const reopenedByHost = (guest: GuestDetails): GuestDetails => ({
  ...guest,
  repliesReopened: { by: HOST, at: AFTER_CLOSE },
});
const invitedBySoirely = (guest: GuestDetails): GuestDetails => ({
  ...guest,
  invitation: { at: TODAY, how: 'soirelyMessage', by: null },
});
const relinkedToday = (guest: GuestDetails): GuestDetails => ({
  ...guest,
  linkReplacement: { at: TODAY, notice: 'unsent' },
});

const onTheDay = (guest: string, part: Partial<PageStart> = {}): PageStart =>
  on(guest, { closed: true, clock: ON_THE_DAY, ...part });
const recording = (guest: string, record: RecordStart, part: Partial<PageStart> = {}): PageStart =>
  on(guest, { over: 'record', record, ...part });

const notReplaced = (again: PageStart['again'], part: Partial<PageStart> = {}): PageStart =>
  on(INES, { offlineAsOf: '09:36', said: 'notReplacedOffline', again, ...part });
const readAgain = (finds: Found): PageStart['again'] => ({ finds, fails: 0, done: true });
const failsOnce = (finds: Found): PageStart['again'] => ({ finds, fails: 1, done: false });

const receiptBounced = (guest: GuestDetails): GuestDetails => ({
  ...guest,
  replyReceipts: (guest.replyReceipts ?? []).map((receipt) => ({
    ...receipt,
    state: 'bounced',
    code: '5.2.2',
  })),
});

export const STARTS: Record<StateKey, PageStart> = {
  top: on(INES),
  'further-down': on(INES, { further: true }),
  menu: on(INES, { over: 'menu' }),
  'no-reply': on(EMEKA),
  'no-reply-menu': on(EMEKA, { over: 'menu' }),
  'from-companion': on(EMEKA, { companion: 0 }),
  'from-another-companion': on(JAMAL, { companion: 1 }),
  'not-invited': on(BISI),
  'not-sure': on(FOLASADE),
  'link-reported': on(INES, { reported: true }),
  'replace-link': on(INES, { reported: true, over: 'replace' }),
  'link-replaced': on(INES, { told: relinkedToday, further: true }),
  'replies-closed': on(EMEKA, { closed: true }),
  'reply-reopened': on(EMEKA, { closed: true, told: reopenedByHost }),
  view: on(INES, { member: 'viewer' }),
  'message-only': on(EMEKA, { member: 'messages', over: 'menu' }),
  loading: on(INES, { read: 'loading' }),
  'load-failed': on(INES, { read: 'failed' }),
  'not-found': on(INES, { read: 'gone' }),
  offline: on(INES, { offlineAsOf: '09:36' }),
  saved: on(INES, { said: 'saved' }),
  'not-saved': on(EMEKA, { said: 'unmarkFailed' }),
  'not-saved-no-retry': on(EMEKA, { said: 'unmarkFailed', told: invitedBySoirely }),
  paused: on(EMEKA, { phase: 'paused' }),
  'larger-text': on(INES, { largerText: true }),
  'larger-text-long-name': on(FOLASADE, { largerText: true }),
  'larger-text-menu': on(EMEKA, { largerText: true, over: 'menu' }),
  'reply-by-phone': on(INES, { told: repliedByPhone, further: true }),
  'asked-again': on(FOLASADE, {
    told: (guest) => ({ ...guest, askAgain: { kind: 'will', on: '2026-11-01' } }),
    further: true,
  }),
  'asked-again-sent': on(FOLASADE, {
    told: (guest) => ({ ...guest, askAgain: { kind: 'asked', on: '2026-10-23' } }),
    further: true,
  }),
  'not-asked-again': on(FOLASADE, {
    told: (guest) => ({ ...guest, askAgain: { kind: 'wont' } }),
    further: true,
  }),
  'email-not-delivered': on(INES, { told: receiptBounced, further: true }),
  'not-coming': on(CAMILLE, { further: true }),
  'closed-change': on(INES, { closed: true }),
  household: on(SOPHIE),
  seated: on('Isabel Carvalho'),
  'not-replaced': on(INES, { said: 'notReplaced' }),
  draft: on(INES, {
    phase: 'draft',
    over: 'menu',
    told: (guest) => ({ ...guest, email: null, added: ADDED }),
  }),
  'closed-view': on(EMEKA, { closed: true, member: 'viewer' }),
  'record-reply': on(EMEKA, { over: 'record' }),
  'mark-invited': on(BISI, { over: 'mark' }),
  agree: on(EMEKA, { over: 'agree' }),
  tell: on(INES, { over: 'tell', told: relinkedToday }),
  'tell-left': on(INES, { said: 'linkReplaced', told: relinkedToday }),
  'not-replaced-offline': notReplaced(null),
  'link-kept': notReplaced(readAgain('sameLink')),
  'link-kept-view': notReplaced(readAgain('mayOnlyView')),
  'link-changed': notReplaced(readAgain('newLink')),
  'link-kept-draft': notReplaced(readAgain('sameLink'), { phase: 'draft' }),
  'try-link-kept': notReplaced(failsOnce('sameLink')),
  'try-link-kept-view': notReplaced(failsOnce('mayOnlyView')),
  'try-link-changed': notReplaced(failsOnce('newLink')),
  'record-answer-needed': recording(EMEKA, { answer: 'coming' }),
  'record-all-answered': recording(EMEKA, {
    answer: 'coming',
    how: 'phone',
    companions: ['coming'],
  }),
  'record-not-chosen': recording(EMEKA, { tried: true }),
  'record-place-refused': recording(EMEKA, { answer: 'coming', how: 'phone', tried: true }),
  'record-alone': recording(ABIMBOLA, { answer: 'coming', how: 'phone' }),
  'record-place-unnamed': recording(FEMI, { answer: 'coming', how: 'inPerson', tried: true }),
  'record-two-unnamed': recording(FEMI, { answer: 'coming' }, { told: withAnotherPlace }),
  'record-household': recording(SOPHIE, { answer: 'coming' }),
  'record-they-replied': recording(
    EMEKA,
    { answer: 'coming', how: 'phone', companions: ['coming'] },
    { arrives: repliesNotComing },
  ),
  'day-not-seated': onTheDay(INES),
  'day-seated': onTheDay(INES, { seat: { table: 'Table 5', seat: 2, section: 'Near the stage' } }),
  'day-no-reply': onTheDay(EMEKA),
  'day-not-coming': onTheDay(CAMILLE),
  reminder: on(ABIMBOLA, { reminds: 'typing-one' }),
  'reminder-long-name': on(FOLASADE, { told: notReplied, reminds: 'typing-one-long-name' }),
  'reminder-long-message': on(ABIMBOLA, { reminds: 'typing-one-long-message' }),
};

/** What is said of a link that could not be replaced: the way back online until the page is read again, then what is true of the link. */
export function saidNow(said: Said | null, offline: boolean, changed: boolean): Said | null {
  if (said !== 'notReplacedOffline' || offline) return said;

  return changed ? 'linkChanged' : 'linkKept';
}

export function clockOf({ clock, closed }: PageStart): string {
  return clock ?? (closed ? AFTER_CLOSE : TODAY);
}

export function standsOf(start: PageStart): Stands {
  return {
    manages: start.member === 'manager',
    messages: start.member !== 'viewer',
    seats: start.member === 'manager',
    phase: start.phase,
    replyBy: REPLY_BY,
    closedOn: start.closed ? REPLY_BY : null,
    ...sinceStart(TOLD.planning.event, clockOf(start)),
  };
}

export function listStartOf(start: PageStart, plain: Start): Start {
  return {
    ...plain,
    at: start.at,
    guest: start.guest,
    member: start.member === 'manager' ? 'manager' : 'viewer',
    stage: start.phase === 'draft' ? 'draft' : 'planning',
    offlineAsOf: start.offlineAsOf,
    largerText: start.largerText,
    opened: start.companion == null ? [] : [start.guest],
  };
}
