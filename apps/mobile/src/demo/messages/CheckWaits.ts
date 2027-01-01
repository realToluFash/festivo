import { listFormat } from '@soirely/domain';

import { liftsAtWords } from '../askLimited.ts';
import type { Action, Check, Draft } from './MessagesModel.ts';
import { CANT_TELL, SMS_ONLY, TO_FIGURES, formatCount } from './MessagesSample.ts';
import { type ChannelKey, W, WW, say } from './MessagesWords.ts';

const IN_TOLD: Record<ChannelKey, string> = { email: 'email', sms: 'text', wa: 'WhatsApp' };

/** The check's told line follows the ticks, listed in the language; with none ticked Soirely tells nobody (sc-3954). */
export function toldLineOf(channels: Draft['channels'], locale = 'en-US'): string {
  const ticked = (['email', 'sms', 'wa'] as const).filter((key) => channels[key]);
  if (ticked.length === 0) return W.nobodyTold;

  return say.toldHowBy(
    listFormat(locale, { style: 'long', type: 'conjunction' }).format(
      ticked.map((key) => IN_TOLD[key]),
    ),
  );
}

/** `limited` opens a state past the hourly limit (sc-171229); once pressed it reads as `failed` with the 429's minute. */
export type Ask = 'ready' | 'asking' | 'sent' | 'failed' | 'limited';

/** Who reads the check: with billing.manage the app's line, without it Ask an owner; `owners` picks the confirmation's form. */
export interface Waits {
  canBill: boolean;
  owners: number;
  ask: Ask;
}

export interface WaysPast {
  label: string;
  drops: readonly ChannelKey[];
}

export interface WaitsCheck {
  check: Check;
  told: string;
  either: boolean;
  waiting: readonly { key: 'sms' | 'wa'; count: number }[];
  way: WaysPast | null;
}

export const OWNER: Waits = { canBill: true, owners: 2, ask: 'ready' };
/** Bisi Okafor, Admin, without billing.manage: Ask an owner. */
export const ADMIN: Waits = { canBill: false, owners: 2, ask: 'ready' };

function ticks(...on: readonly ChannelKey[]): Record<ChannelKey, boolean> {
  return { email: on.includes('email'), sms: on.includes('sms'), wa: on.includes('wa') };
}

/** Each sc-3963 `?state=`, on Coming · 96 at a balance of 0 credits; Bisi Okafor, Admin, reads the ask states. */
export const WAITS_STARTS: Partial<
  Record<
    string,
    { channels: Record<ChannelKey, boolean>; waits: Waits; step: 'check' | 'countdown' }
  >
> = {
  checkWaitsWa: { channels: ticks('email', 'wa'), waits: OWNER, step: 'check' },
  checkWaitsSms: { channels: ticks('email', 'sms'), waits: OWNER, step: 'check' },
  checkWaitsBoth: { channels: ticks('email', 'sms', 'wa'), waits: OWNER, step: 'check' },
  checkWaitsNoEmail: { channels: ticks('sms', 'wa'), waits: OWNER, step: 'check' },
  checkWaitsOnly: { channels: ticks('wa'), waits: OWNER, step: 'check' },
  askOwner: { channels: ticks('email', 'sms'), waits: ADMIN, step: 'check' },
  askSent: { channels: ticks('email', 'sms'), waits: { ...ADMIN, ask: 'sent' }, step: 'check' },
  askSentOne: {
    channels: ticks('email', 'sms'),
    waits: { ...ADMIN, owners: 1, ask: 'sent' },
    step: 'check',
  },
  askFailed: {
    channels: ticks('email', 'sms'),
    waits: { ...ADMIN, ask: 'failed' },
    step: 'check',
  },
  askLimited: {
    channels: ticks('email', 'sms'),
    waits: { ...ADMIN, ask: 'limited' },
    step: 'check',
  },
  sendWithout: { channels: ticks('email'), waits: OWNER, step: 'countdown' },
};

function wayOf(channels: Record<ChannelKey, boolean>): WaysPast | null {
  if (!channels.email) return null;
  if (channels.sms && channels.wa) return { label: WW.emailOnly, drops: ['sms', 'wa'] };

  return channels.wa
    ? { label: WW.withoutWa, drops: ['wa'] }
    : { label: WW.withoutSms, drops: ['sms'] };
}

/** At 0 credits every ticked paid message waits (sc-3932); each phone is told once, by WhatsApp where they agreed (sc-3954). Null when nothing waits. */
export function waitsCheckOf(draft: Draft, balance: number, locale = 'en-US'): WaitsCheck | null {
  const { channels, to } = draft;
  if (balance > 0 || draft.zero.includes(to) || (!channels.sms && !channels.wa)) return null;
  const figures = TO_FIGURES[to];
  const counts = {
    email: figures.email,
    sms: channels.wa ? figures.sms - figures.wa : figures.sms,
    wa: figures.wa,
  };
  const ticked = (['email', 'sms', 'wa'] as const).filter((key) => channels[key]);
  const smsOff = channels.email && !channels.sms ? SMS_ONLY[to].length : 0;
  const phones = channels.sms ? figures.sms : figures.wa;
  const cantTell = channels.email ? figures.cantTell + smsOff : figures.count - phones;
  const names = (smsOff > 0 ? SMS_ONLY[to] : CANT_TELL[to]).slice(0, 2);
  const waiting = (['wa', 'sms'] as const)
    .filter((key) => channels[key])
    .map((key) => ({ key, count: counts[key] }));

  return {
    check: {
      count: figures.count,
      told: ticked.map((key) => ({ key, count: counts[key] })),
      cantTell,
      smsOff,
      names,
      seeAll: cantTell > names.length,
      credits: 0,
      after: formatCount(balance),
      whatsApp: channels.wa,
    },
    told: toldLineOf(channels, locale),
    either: channels.email,
    waiting,
    way: wayOf(channels),
  };
}

/** Send without: straight into the ten seconds, as Send does, less the dropped channels; the check keeps its ticks until Soirely answers, and nobody moves to another channel. */
export function sendWithout(drops: readonly ChannelKey[]): Action[] {
  return [{ type: 'confirm', without: drops }];
}

/** A press while one is under way, or once sent, sends nothing more; a press after a failure clears it and tries again. */
export function pressAsk(ask: Ask): { ask: Ask; sends: boolean } {
  return ask === 'asking' || ask === 'sent'
    ? { ask, sends: false }
    : { ask: 'asking', sends: true };
}

export function askAnswered(ask: Ask, ok: boolean): Ask {
  if (ask !== 'asking') return ask;

  return ok ? 'sent' : 'failed';
}

/** The not-sent line: with the minute a 429 named, on the reader's own clock; otherwise in a moment (sc-171229). */
export function notSentWords(liftsAt: number | null, locale = 'en-GB', timeZone?: string): string {
  return liftsAt == null ? WW.askFailed : say.askLimited(liftsAtWords(liftsAt, locale, timeZone));
}

/** The ask's answer comes back after this long in the demo; it always goes. */
export const ASK_MS = 700;
