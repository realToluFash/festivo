import type { GuestDetails } from '@soirely/api-client';

import type { Start } from '../guestList/guestListRules.ts';
import type { Phase, Stands } from './guestPageRules.ts';
import {
  ADDED,
  AFTER_CLOSE,
  BISI,
  CAMILLE,
  EMEKA,
  FOLASADE,
  HOST,
  INES,
  JAMAL,
  REPLY_BY,
  SOPHIE,
  TODAY,
  repliedByPhone,
} from './guestPageSample.ts';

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
  | 'menu'
  | 'replace'
  | 'record'
  | 'mark'
  | 'agree'
  | 'tell'
  | 'edit'
  | 'message'
  | 'seat'
  | 'conversation';
export type Said =
  | 'saved'
  | 'recorded'
  | 'unmarked'
  | 'unmarkFailed'
  | 'notReplaced'
  | 'notReopened'
  | 'notCopied'
  | 'offline';

export interface PageStart {
  guest: string;
  companion: number | null;
  /** The list's first row, where the page is beside it or goes back to it. */
  at: string;
  member: Member;
  phase: Phase;
  closed: boolean;
  read: Read;
  reported: boolean;
  offlineAsOf: string | null;
  over: Over | null;
  said: Said | null;
  further: boolean;
  largerText: boolean;
  told: (guest: GuestDetails) => GuestDetails;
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

function on(guest: string, part: Partial<PageStart> = {}): PageStart {
  return {
    guest,
    companion: null,
    at: AT[guest] ?? guest,
    member: 'manager',
    phase: 'live',
    closed: false,
    read: 'read',
    reported: false,
    offlineAsOf: null,
    over: null,
    said: null,
    further: false,
    largerText: false,
    told: (told) => told,
    ...part,
  };
}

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
};

export function standsOf(start: PageStart): Stands {
  return {
    manages: start.member === 'manager',
    messages: start.member !== 'viewer',
    seats: start.member === 'manager',
    phase: start.phase,
    replyBy: REPLY_BY,
    closedOn: start.closed ? REPLY_BY : null,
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
