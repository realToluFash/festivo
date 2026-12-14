/** sc-163882: the warning 48 hours before an automatic send the credits can't cover, on Messages, its Automatic messages row and the bell. Boards: Messages-CreditsWarning, CreditsWarning-Bell (page 36 · Messaging, Soirely — Redesign 3). */

import {
  type AutoKey,
  type AutoStateName,
  AW,
  SEND_TIME,
  cardAbout,
  paidCredits,
  reminderCredits,
  seed,
  waiting,
} from './automaticMessages.ts';
import { liftsAtWords } from './askLimited.ts';
import { demoWords } from './demoWords.ts';
import { WW } from './messagesWaitsWords.ts';

export const CW = {
  title: 'Not enough credits for {{message}}',
  text_one:
    'It sends on {{date}} and its SMS and WhatsApp messages need about {{count}} credit. Email goes either way.',
  text_other:
    'It sends on {{date}} and its SMS and WhatsApp messages need about {{count}} credits. Email goes either way.',
  rowMark: 'Not enough credits to send on {{date}}',
  addCredits: 'Add credits',
  inApp: 'Credits cannot be added in the app.',
  bellLine: '{{event}} · sends on {{date}}',
  sendsAt: '{{day}} at {{time}}',
  askOwner: WW.askOwner,
  ownersSent_one: WW.ownersSent_one,
  ownersSent_other: WW.ownersSent_other,
  askFailed: WW.askFailed,
  askLimited: WW.askLimited,
} as const;

const cw = demoWords(CW);

export const CREDITS_WARNING_GROUP = 'Not enough credits for an automatic message (sc-163882)';

export const CREDITS_WARNING_STATES = [
  { key: 'creditsWarning', name: 'Owner: one banner, Add credits, and the row mark' },
  { key: 'creditsWarningAsk', name: 'Administrator: one banner, Ask an owner' },
  { key: 'creditsWarningAsking', name: 'Administrator: Ask an owner under way' },
  { key: 'creditsWarningAsked', name: 'Administrator: asked, the confirmation' },
  { key: 'creditsWarningAskedOne', name: 'Administrator: asked, one owner' },
  { key: 'creditsWarningAskFailed', name: 'Administrator: Not sent. Try again in a moment.' },
  {
    key: 'creditsWarningAskLimited',
    name: 'Administrator: past the hourly limit, Not sent. Try again at the minute',
  },
  { key: 'creditsWarningTwo', name: 'Owner: two banners in send order' },
  { key: 'creditsWarningTwoAsk', name: 'Administrator: two banners, Ask an owner on each' },
  {
    key: 'creditsWarningTwoAsking',
    name: 'Administrator: two banners, the second sending, the first inert',
  },
  {
    key: 'creditsWarningTwoAsked',
    name: 'Administrator: asked from the second, both confirmed, focus on the second',
  },
  {
    key: 'creditsWarningTwoAskFailed',
    name: 'Administrator: not sent, the line under the second only',
  },
  {
    key: 'creditsWarningTwoAskLimited',
    name: 'Administrator: past the hourly limit, the line under the second only',
  },
  { key: 'creditsWarningMoved', name: 'The send moved: the banner and the row show its new date' },
  {
    key: 'creditsWarningCleared',
    name: 'Live: a banner arrives, then credits are added and every mark clears',
  },
  { key: 'creditsWarningBell', name: 'The bell: the warning’s item, opening Messages' },
  {
    key: 'creditsWarningBellMuted',
    name: 'The bell on a muted event: the warning’s item marked Muted',
  },
] as const;

export type CreditsWarningState = (typeof CREDITS_WARNING_STATES)[number]['key'];

export function isCreditsWarningState(state: string | null): state is CreditsWarningState {
  return CREDITS_WARNING_STATES.some((one) => one.key === state);
}

export interface Warning {
  key: AutoKey;
  message: string;
  date: string;
  /** That one send's credits: not the message's other sends, nor the sends before it. */
  count: number;
}

export type Way = 'add' | 'ask';
export type Ask = 'ready' | 'asking' | 'sent' | 'failed';

export interface AskState {
  ask: Ask;
  /** The banner whose Ask an owner was pressed: its confirmation is the one announced and focused, and Not sent shows under it only. */
  pressed: AutoKey | null;
}

export interface WarnStart extends AskState {
  warnings: readonly Warning[];
  way: Way;
  owners: number;
  live: boolean;
  bell: boolean;
  /** The bell opens on a muted event: the warning's items arrived after it was muted, so each is marked Muted. */
  bellMuted: boolean;
  card: AutoStateName;
  /** The server stand-in refuses Ask an owner with a 429 and Retry-After until the hour frees up (sc-171229). */
  limited: boolean;
}

/** The Reminders to answer send one day before the reply-by date, and the day it moves to when the reply-by date does. */
export const REMINDERS_DAY = '2026-12-10';
export const MOVED_DAY = '2026-12-11';

export const BEFORE_DAY = '2026-12-18';

const dayFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

export function sendsAt(day: string): string {
  return cw.filled(CW.sendsAt, {
    day: dayFormat.format(new Date(`${day}T00:00:00Z`)),
    time: SEND_TIME,
  });
}

/** One day's Reminders to answer to the guests who owe something then, by SMS and WhatsApp, in the card's sample. */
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
    date: sendsAt(BEFORE_DAY),
    count: paidCredits(seed('bycPaidOn').plan, true),
  };
}

const ONE: WarnStart = {
  warnings: [remindersWarning()],
  way: 'add',
  ask: 'ready',
  pressed: null,
  owners: 2,
  live: false,
  bell: false,
  bellMuted: false,
  card: 'bycPaidOn',
  limited: false,
};

const TWO: WarnStart = { ...ONE, warnings: [remindersWarning(), beforeWarning()] };

export function warnStartOf(state: string | null): WarnStart | null {
  if (!isCreditsWarningState(state)) return null;

  switch (state) {
    case 'creditsWarning':
      return { ...ONE, live: true };
    case 'creditsWarningAsk':
      return { ...ONE, way: 'ask', live: true };
    case 'creditsWarningAsking':
      return { ...ONE, way: 'ask', ask: 'asking', pressed: 'reminders' };
    case 'creditsWarningAsked':
      return { ...ONE, way: 'ask', ask: 'sent', pressed: 'reminders', live: true };
    case 'creditsWarningAskedOne':
      return { ...ONE, way: 'ask', ask: 'sent', pressed: 'reminders', owners: 1 };
    case 'creditsWarningAskFailed':
      return { ...ONE, way: 'ask', ask: 'failed', pressed: 'reminders' };
    case 'creditsWarningAskLimited':
      return { ...ONE, way: 'ask', ask: 'failed', pressed: 'reminders', limited: true };
    case 'creditsWarningTwo':
      return TWO;
    case 'creditsWarningTwoAsk':
      return { ...TWO, way: 'ask' };
    case 'creditsWarningTwoAsking':
      return { ...TWO, way: 'ask', ask: 'asking', pressed: 'before' };
    case 'creditsWarningTwoAsked':
      return { ...TWO, way: 'ask', ask: 'sent', pressed: 'before' };
    case 'creditsWarningTwoAskFailed':
      return { ...TWO, way: 'ask', ask: 'failed', pressed: 'before' };
    case 'creditsWarningTwoAskLimited':
      return { ...TWO, way: 'ask', ask: 'failed', pressed: 'before', limited: true };
    case 'creditsWarningMoved':
      return { ...ONE, warnings: [remindersWarning(MOVED_DAY)] };
    case 'creditsWarningCleared':
      return { ...ONE, warnings: [], live: true };
    case 'creditsWarningBell':
      return { ...TWO, bell: true };
    case 'creditsWarningBellMuted':
      return { ...TWO, bell: true, bellMuted: true };
  }
}

export function cardOf(state: string | null): AutoStateName | null {
  return warnStartOf(state)?.card ?? null;
}

/** Ask an owner pressed on a banner: while one ask is under way, another press sends nothing; any press clears a Not sent line. */
export function pressAsk(s: AskState, key: AutoKey): AskState {
  if (s.ask === 'asking' || s.ask === 'sent') return s;

  return { ask: 'asking', pressed: key };
}

export function answerAsk(s: AskState, sent: boolean): AskState {
  if (s.ask !== 'asking') return s;

  return { ...s, ask: sent ? 'sent' : 'failed' };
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

export const titleOf = (warning: Warning): string =>
  cw.filled(CW.title, { message: warning.message });

export const textOf = (warning: Warning): string =>
  cw.many('text', warning.count, { date: warning.date });

export const rowMarkOf = (warning: Warning): string =>
  cw.filled(CW.rowMark, { date: warning.date });

export const bellLineOf = (warning: Warning, event: string): string =>
  cw.filled(CW.bellLine, { event, date: warning.date });

export const askedOf = (owners: number): string => cw.many('ownersSent', owners);

/** Not sent: with the minute a 429 named, when it can be sent again; otherwise in a moment (sc-171229). */
export const askFailedOf = (liftsAt: number | null): string =>
  liftsAt == null ? CW.askFailed : cw.filled(CW.askLimited, { time: liftsAtWords(liftsAt) });

export function nextShort(warnings: readonly Warning[]): Warning | null {
  const has = (key: AutoKey) => warnings.some((one) => one.key === key);

  if (!has('reminders')) return remindersWarning();

  return has('before') ? null : beforeWarning();
}

export function arrive(warnings: readonly Warning[]): readonly Warning[] {
  const next = nextShort(warnings);

  return next == null ? warnings : [...warnings, next];
}
