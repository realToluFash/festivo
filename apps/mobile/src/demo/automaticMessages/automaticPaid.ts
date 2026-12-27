import { type Channel, CHANNELS } from '../writeToGuests/writeRules.ts';
import {
  type Guest,
  type Message,
  type OffQuestion,
  type Paid,
  type Point,
  type Refusal,
  type SavedAsk,
  type Setup,
  type State,
  type Switch,
  type Went,
  aheadOf,
  isOn,
  needsReplyBy,
  nowOf,
  offQuestion,
  savedAsksOf,
  stateOf,
  waitingOf,
} from './automaticRules.ts';

const WARNED_WITHIN = 48 * 3_600_000;

const canEmail = (guest: Guest): boolean => guest.email != null && !guest.emailStopped;

/** What delivers it to a guest. A reminder follows their invitation, with email where nothing else is left; Before you come does not. */
export function channelsTo(setup: Setup, message: Message, guest: Guest): Channel[] {
  const { switches, templates } = setup;
  const email = canEmail(guest);
  const chats = guest.mobile && guest.whatsApp;
  if (message === 'before') {
    const texts = switches.beforeTexts && guest.mobile;

    return [
      ...(email ? (['email'] as const) : []),
      ...(texts ? [chats && templates.before ? ('whatsapp' as const) : ('sms' as const)] : []),
    ];
  }
  const invited = (channel: Channel) => guest.invitedBy.includes(channel);
  const whatsapp = switches.remindersWhatsApp && invited('whatsapp') && chats && templates.page;
  const sms = switches.remindersSms && invited('sms') && guest.mobile && !whatsapp;
  const byInvitation: Channel[] = [
    ...(email && invited('email') ? (['email'] as const) : []),
    ...(sms ? (['sms'] as const) : []),
    ...(whatsapp ? (['whatsapp'] as const) : []),
  ];

  return byInvitation.length === 0 && email ? ['email'] : byInvitation;
}

/** The paid options a message's Channels shows, as the app does: with none, its card has no Channels. */
export function paidOf(setup: Setup, message: Message): Paid[] {
  const on = isOn(setup, message);
  if (message === 'before') return on ? ['beforeTexts'] : [];
  const whatsApp =
    setup.live && (on || setup.switches.remindersWhatsApp || savedAsksOf(setup).length > 0);

  return [
    ...(on ? (['remindersSms'] as const) : []),
    ...(whatsApp ? (['remindersWhatsApp'] as const) : []),
  ];
}

const messageOf = (paid: Paid): Message => (paid === 'beforeTexts' ? 'before' : 'reminders');
const isPaidBy = (paid: Paid, channel: Channel): boolean =>
  paid === 'beforeTexts'
    ? channel !== 'email'
    : channel === (paid === 'remindersSms' ? 'sms' : 'whatsapp');

function paidSends(setup: Setup, points: readonly Point[], pays: (one: Channel) => boolean) {
  return points
    .flatMap((point) => point.sends.map(({ guest }) => channelsTo(setup, point.message, guest)))
    .flat()
    .filter(pays).length;
}

export type Estimate =
  { state: 'loading' } | { state: 'unavailable' } | { state: 'calculated'; credits: number };

/** A credit a text over every send still to go, as if the option were on. */
export function estimateOf(setup: Setup, paid: Paid): Estimate {
  const state = setup.estimates[paid];
  if (state !== 'calculated') return { state };
  const asIfOn = { ...setup, switches: { ...setup.switches, [paid]: true } };

  return {
    state,
    credits: paidSends(asIfOn, aheadOf(setup, messageOf(paid)), (one) => isPaidBy(paid, one)),
  };
}

export function figureOf(estimate: Estimate): number | null {
  return estimate.state === 'calculated' && estimate.credits > 0 ? estimate.credits : null;
}

export function notesEstimates(setup: Setup, message: Message): boolean {
  return (
    message === 'reminders' &&
    paidOf(setup, message).some((paid) => figureOf(estimateOf(setup, paid)) != null)
  );
}

const isMessage = (key: Switch): key is Message => key === 'reminders' || key === 'before';

export function canPress(setup: Setup, key: Switch): boolean {
  if (!setup.live || !setup.may.manage) return false;
  if (key === 'reminders' && needsReplyBy(setup)) return false;

  return isMessage(key) || setup.switches[key] || setup.estimates[key] === 'calculated';
}

export interface Warning {
  message: Message;
  day: string;
  at: number;
  credits: number;
}

/** Sends within 48 hours that the balance will not cover once the sends before them are paid. */
export function warningsOf(setup: Setup): Warning[] {
  const points = [...aheadOf(setup, 'reminders'), ...aheadOf(setup, 'before')].sort(
    (a, b) => a.at - b.at,
  );
  let taken = 0;

  return points.flatMap((point) => {
    const credits = paidSends(setup, [point], (one) => one !== 'email');
    taken += credits;
    const soon = point.at <= nowOf(setup) + WARNED_WITHIN;

    return credits > 0 && setup.credits < taken && soon
      ? [{ message: point.message, day: point.day, at: point.at, credits }]
      : [];
  });
}

export interface Reach {
  day: string;
  reached: number;
  total: number;
}

const broughtBy = (setup: Setup, { message, to, switches }: Went): Channel[][] =>
  setup.guests
    .filter((guest) => to.includes(guest.id))
    .map((guest) => channelsTo({ ...setup, switches }, message, guest));

export function reachOf(setup: Setup, went: Went): Reach {
  const all = broughtBy(setup, went);

  return {
    day: went.day,
    reached: all.filter((channels) => channels.length > 0).length,
    total: all.length,
  };
}

export function channelsGone(setup: Setup, went: Went): Channel[] {
  const used = new Set(broughtBy(setup, went).flat());

  return CHANNELS.filter((channel) => used.has(channel));
}

export function beforeSent(setup: Setup): Reach | null {
  const went = setup.went.find((one) => one.message === 'before');

  return went == null ? null : reachOf(setup, went);
}

export type Next =
  | { kind: 'next'; day: string; count: number }
  | { kind: 'requested'; day: string; count: number }
  | { kind: 'sent'; day: string; count: number }
  | { kind: 'short'; day: string };

export interface Summary {
  state: State;
  noReplyBy: boolean;
  line: Next | null;
}

const onlyRequested = (point: Point): boolean =>
  point.timings.every((timing) => timing === 'requested');

export function summaryOf(setup: Setup, message: Message): Summary {
  const point = aheadOf(setup, message)[0];
  const short = warningsOf(setup).find((one) => one.message === message);
  const sent = message === 'before' ? beforeSent(setup) : null;
  const count = point?.sends.length ?? 0;
  const line = (): Next | null => {
    if (short != null) return { kind: 'short', day: short.day };
    if (point != null)
      return !isOn(setup, message) && onlyRequested(point)
        ? { kind: 'requested', day: point.day, count }
        : { kind: 'next', day: point.day, count };

    return sent == null ? null : { kind: 'sent', day: sent.day, count: sent.total };
  };

  return {
    state: stateOf(setup, message),
    noReplyBy: setup.live && message === 'reminders' && setup.replyBy == null,
    line: line(),
  };
}

export interface CardFacts {
  /** Null leaves out the row that ends in Channels. */
  waiting: number | null;
  short: string | null;
  next: SavedAsk | null;
  saved: readonly SavedAsk[];
  sent: Reach | null;
}

export function cardOf(setup: Setup, message: Message): CardFacts {
  const on = isOn(setup, message);
  const point = aheadOf(setup, message)[0];

  return {
    waiting: paidOf(setup, message).length === 0 ? null : waitingOf(setup, message),
    short: warningsOf(setup).find((one) => one.message === message)?.day ?? null,
    next: on && point != null ? { day: point.day, count: point.sends.length } : null,
    saved: on || message === 'before' ? [] : savedAsksOf(setup),
    sent: message === 'before' ? beforeSent(setup) : null,
  };
}

export type Trouble = Refusal | 'notSaved';

export interface Live {
  setup: Setup;
  saving: Readonly<Partial<Record<Switch, boolean>>>;
  troubles: Readonly<Partial<Record<Switch, Trouble>>>;
  asking: Message | null;
}

export const startLive = (setup: Setup): Live => ({
  setup,
  saving: {},
  troubles: {},
  asking: null,
});

export function shownOn({ setup, saving }: Live, key: Switch): boolean {
  return saving[key] ?? (isMessage(key) ? isOn(setup, key) : setup.switches[key]);
}

function begin(live: Live, key: Switch, on: boolean): Live {
  const troubles = { ...live.troubles };
  delete troubles[key];

  return { ...live, asking: null, saving: { ...live.saving, [key]: on }, troubles };
}

export function questionOf(live: Live): OffQuestion | null {
  return live.asking == null ? null : offQuestion(live.setup, live.asking);
}

export function press(live: Live, key: Switch): Live {
  if (live.saving[key] != null || !canPress(live.setup, key)) return live;
  const on = !shownOn(live, key);
  if (!on && isMessage(key) && offQuestion(live.setup, key) != null)
    return { ...live, asking: key };

  return begin(live, key, on);
}

export function answer(live: Live, turnOff: boolean): Live {
  if (live.asking == null) return live;

  return turnOff ? begin(live, live.asking, false) : { ...live, asking: null };
}

function troubleWith({ connected, live, may, refuses }: Setup, key: Switch): Trouble | null {
  if (!connected) return 'notSaved';
  if (!may.manage) return 'notAllowed';

  return live ? (refuses[key] ?? null) : 'eventState';
}

/** A save lands on the event as it is by then: it changes its own switch, or leaves it and says why. */
export function settle(live: Live, key: Switch): Live {
  const on = live.saving[key];
  if (on == null) return live;
  const saving = { ...live.saving };
  delete saving[key];
  const trouble = troubleWith(live.setup, key);
  if (trouble != null) return { ...live, saving, troubles: { ...live.troubles, [key]: trouble } };

  return {
    ...live,
    saving,
    setup: { ...live.setup, switches: { ...live.setup.switches, [key]: on } },
  };
}
