/** sc-163882 in the app: the banners on Messages and the row mark in Automatic messages, as the web's demo has them (Messages-CreditsWarning, page 36 · Messaging). */

import { createContext } from 'react';

import {
  type AutoKey,
  AW,
  SEND_TIME,
  cardAbout,
  paidCredits,
  reminderCredits,
  seed,
  waiting,
} from './AutomaticModel.ts';
import { notSentWords } from './CheckWaits.ts';
import { W, WW, say } from './MessagesWords.ts';

export const CW = {
  title: (message: string) => `Not enough credits for ${message}`,
  text: (date: string, count: number) =>
    `It sends on ${date} and its SMS and WhatsApp messages need about ${count} ${count === 1 ? 'credit' : 'credits'}. Email goes either way.`,
  rowMark: (date: string) => `Not enough credits to send on ${date}`,
  sendsOn: (date: string) => `sends on ${date}`,
  inApp: W.creditsNotInApp,
  askOwner: WW.askOwner,
  askFailed: WW.askFailed,
  /** With the minute a 429 named, when it can be sent again; otherwise in a moment (sc-171229). */
  notSent: (liftsAt: number | null) => notSentWords(liftsAt),
  asked: say.ownersAsked,
} as const;

export const CREDITS_STATES = [
  'creditsWarning',
  'creditsWarningAsk',
  'creditsWarningAsking',
  'creditsWarningAsked',
  'creditsWarningAskedOne',
  'creditsWarningAskFailed',
  'creditsWarningAskLimited',
  'creditsWarningTwo',
  'creditsWarningTwoAsk',
  'creditsWarningTwoAsking',
  'creditsWarningTwoAsked',
  'creditsWarningTwoAskFailed',
  'creditsWarningTwoAskLimited',
  'creditsWarningMoved',
  'creditsWarningCleared',
  'creditsWarningBell',
  'creditsWarningBellMuted',
] as const;

/** The states that open the bell over Messages, as `bell` does. */
export const CREDITS_BELL_STATES: readonly CreditsState[] = [
  'creditsWarningBell',
  'creditsWarningBellMuted',
];

export type CreditsState = (typeof CREDITS_STATES)[number];

export const isCreditsState = (state: string | null | undefined): state is CreditsState =>
  CREDITS_STATES.some((one) => one === state);

export const CREDITS_BOARDS: Record<CreditsState, readonly [string, string]> = {
  creditsWarning: [
    'not enough credits',
    'The Owner: the banner with Credits cannot be added in the app.',
  ],
  creditsWarningAsk: ['not enough credits, Ask an owner', 'Bisi Okafor, Admin'],
  creditsWarningAsking: [
    'not enough credits, asking',
    'The turning mark; a second press sends nothing',
  ],
  creditsWarningAsked: ['not enough credits, asked', 'The owners have been sent the link'],
  creditsWarningAskedOne: [
    'not enough credits, asked, one owner',
    'The owner has been sent the link',
  ],
  creditsWarningAskFailed: ['not enough credits, not sent', 'Not sent. Try again in a moment.'],
  creditsWarningAskLimited: [
    'not enough credits, past the hourly limit',
    'Not sent. Try again at the minute.',
  ],
  creditsWarningTwo: ['two sends short', 'Two banners in send order, the app’s line on each'],
  creditsWarningTwoAsk: ['two sends short, Ask an owner', 'Ask an owner on each banner'],
  creditsWarningTwoAsking: [
    'two sends short, the second asking',
    'The first banner’s Ask an owner sends nothing meanwhile',
  ],
  creditsWarningTwoAsked: [
    'two sends short, asked from the second',
    'Both confirmed; only the second is read out',
  ],
  creditsWarningTwoAskFailed: [
    'two sends short, not sent',
    'Not sent under the second banner only',
  ],
  creditsWarningTwoAskLimited: [
    'two sends short, past the hourly limit',
    'Not sent. Try again at the minute, under the second banner only',
  ],
  creditsWarningMoved: ['not enough credits, the send moved', 'The banner shows its new date'],
  creditsWarningCleared: [
    'not enough credits, live',
    'A banner arrives, then credits are added and it clears',
  ],
  creditsWarningBell: [
    'not enough credits, the bell',
    'One item per warned send, under Messages, opening its banner',
  ],
  creditsWarningBellMuted: [
    'not enough credits, the bell on a muted event',
    'Each warning’s item marked Muted',
  ],
};

export interface Warning {
  key: AutoKey;
  message: string;
  date: string;
  count: number;
}

export type Ask = 'ready' | 'asking' | 'sent' | 'failed';

export interface AskState {
  ask: Ask;
  pressed: AutoKey | null;
}

export interface CreditsStart extends AskState {
  warnings: readonly Warning[];
  canBill: boolean;
  owners: number;
  live: boolean;
  /** The bell opens on a muted event: the warnings arrived after it was muted, so each item is marked Muted. */
  bellMuted?: boolean;
  /** The server stand-in refuses Ask an owner with a 429 and Retry-After until the hour frees up (sc-171229). */
  limited?: boolean;
}

export const REMINDERS_DAY = '2026-12-10';

/** One day's Reminders to answer to the guests who owe something then, by SMS alone, derived as the web's demo derives it. */
export function remindersSendCredits(day: string): number {
  const { plan } = seed('live');
  const about = cardAbout(plan);
  const byId = new Map(plan.guests.map((one) => [one.id, one]));

  return waiting(plan, 'reminders')
    .filter((send) => send.day === day)
    .reduce((sum, send) => {
      const guest = byId.get(send.guest);

      return guest == null ? sum : sum + reminderCredits(guest, send.owed, about);
    }, 0);
}

const DAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

export const sendsAt = (day: string): string =>
  `${DAY.format(new Date(`${day}T00:00:00Z`))} at ${SEND_TIME}`;

export function remindersWarning(day = REMINDERS_DAY): Warning {
  return {
    key: 'reminders',
    message: AW.reminders,
    date: sendsAt(day),
    count: remindersSendCredits(REMINDERS_DAY),
  };
}

export function beforeWarning(): Warning {
  return {
    key: 'before',
    message: AW.before,
    date: sendsAt('2026-12-18'),
    count: paidCredits(seed('bycPaidOn').plan, true),
  };
}

const ONE: CreditsStart = {
  warnings: [remindersWarning()],
  canBill: true,
  ask: 'ready',
  pressed: null,
  owners: 2,
  live: false,
};

const TWO: CreditsStart = { ...ONE, warnings: [remindersWarning(), beforeWarning()] };

export function creditsStart(state: CreditsState): CreditsStart {
  switch (state) {
    case 'creditsWarning':
      return { ...ONE, live: true };
    case 'creditsWarningAsk':
      return { ...ONE, canBill: false, live: true };
    case 'creditsWarningAsking':
      return { ...ONE, canBill: false, ask: 'asking', pressed: 'reminders' };
    case 'creditsWarningAsked':
      return { ...ONE, canBill: false, ask: 'sent', pressed: 'reminders', live: true };
    case 'creditsWarningAskedOne':
      return { ...ONE, canBill: false, ask: 'sent', pressed: 'reminders', owners: 1 };
    case 'creditsWarningAskFailed':
      return { ...ONE, canBill: false, ask: 'failed', pressed: 'reminders' };
    case 'creditsWarningAskLimited':
      return { ...ONE, canBill: false, ask: 'failed', pressed: 'reminders', limited: true };
    case 'creditsWarningTwo':
      return TWO;
    case 'creditsWarningTwoAsk':
      return { ...TWO, canBill: false };
    case 'creditsWarningTwoAsking':
      return { ...TWO, canBill: false, ask: 'asking', pressed: 'before' };
    case 'creditsWarningTwoAsked':
      return { ...TWO, canBill: false, ask: 'sent', pressed: 'before' };
    case 'creditsWarningTwoAskFailed':
      return { ...TWO, canBill: false, ask: 'failed', pressed: 'before' };
    case 'creditsWarningTwoAskLimited':
      return { ...TWO, canBill: false, ask: 'failed', pressed: 'before', limited: true };
    case 'creditsWarningMoved':
      return { ...ONE, warnings: [remindersWarning('2026-12-11')] };
    case 'creditsWarningCleared':
      return { ...ONE, warnings: [], live: true };
    case 'creditsWarningBell':
      return TWO;
    case 'creditsWarningBellMuted':
      return { ...TWO, bellMuted: true };
  }
}

/** One ask covers every banner (pm, #164632): while it is under way another press sends nothing, and any press clears Not sent. */
export function pressAsk(s: AskState, key: AutoKey): AskState {
  if (s.ask === 'asking' || s.ask === 'sent') return s;

  return { ask: 'asking', pressed: key };
}

export function answerAsk(s: AskState, sent: boolean): AskState {
  return s.ask === 'asking' ? { ...s, ask: sent ? 'sent' : 'failed' } : s;
}

export type BannerAsk =
  | { kind: 'button'; busy: boolean; inert: boolean; failed: boolean }
  | { kind: 'sent'; announced: boolean };

export function bannerAsk(s: AskState, key: AutoKey): BannerAsk {
  const mine = s.pressed === key;

  if (s.ask === 'sent') return { kind: 'sent', announced: mine };

  return {
    kind: 'button',
    busy: s.ask === 'asking' && mine,
    inert: s.ask === 'asking' && !mine,
    failed: s.ask === 'failed' && mine,
  };
}

export function nextShort(warnings: readonly Warning[]): Warning | null {
  const has = (key: AutoKey) => warnings.some((one) => one.key === key);

  if (!has('reminders')) return remindersWarning();

  return has('before') ? null : beforeWarning();
}

export const rowMarks = (warnings: readonly Warning[]): Partial<Record<AutoKey, string>> =>
  Object.fromEntries(warnings.map((one) => [one.key, CW.rowMark(one.date)]));

export const CreditsMarks = createContext<Partial<Record<AutoKey, string>>>({});
