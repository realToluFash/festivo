import { addDays, resolvedInstant, wallDay } from '@soirely/domain';

import type { Channel, Person, Saved, To } from '../writeToGuests/writeRules.ts';
import type { Language } from '../writeToGuests/writeWords.ts';

export type Message = 'reminders' | 'before';
export type Paid = 'remindersSms' | 'remindersWhatsApp' | 'beforeTexts';
export type Switch = Message | Paid;
export type Due = 'reply' | 'notSure' | 'requested' | 'names' | 'meals';
export type Timing =
  | 'replies7'
  | 'follow3'
  | 'replies1'
  | 'follow14'
  | 'meals7'
  | 'meals1'
  | 'requested'
  | 'dayBefore';

export const MESSAGES: readonly Message[] = ['reminders', 'before'];
export const SEND_AT = '10:00';
export const AT_MOST_PER_EVENT = 4;

const DUES: readonly Due[] = ['reply', 'notSure', 'requested', 'names', 'meals'];
const TIMINGS: readonly Timing[] = [
  'replies7',
  'follow3',
  'replies1',
  'follow14',
  'meals7',
  'meals1',
  'requested',
  'dayBefore',
];

export interface Guest extends Omit<Person, 'language'> {
  /** What they or their host chose; null goes in the event's language. */
  language: Language | null;
  invitedBy: readonly Channel[];
  owesNames: boolean;
  owesMeals: boolean;
  /** The day a Not sure yet guest asked to be reminded, or never. */
  askAgain: string | null;
}

export interface Outcome {
  to: readonly string[];
  /** A guest's own details that day, where they have changed since. */
  had?: Readonly<Record<string, Partial<Pick<Guest, 'email' | 'mobile' | 'whatsApp'>>>>;
  /** What was not delivered, by guest and channel. */
  missed?: Readonly<Record<string, Partial<Record<Channel, Missed>>>>;
  /** What was sent to one guest again, later. */
  again?: readonly { guest: string; channel: Channel; at: string; held?: boolean }[];
  told?: Readonly<Record<string, { by: string; at: string }>>;
  /** Guests beyond the sample's own, whom SMS alone tells: counted in their group, with no rows. */
  more?: { count: number; group: 'notConfirmed' | 'inProgress' };
}

export type Missed =
  { state: 'sent' } | { state: 'bounced'; code: string } | { state: 'queued'; held: 'credits' };

export interface Went extends Outcome {
  message: Message;
  day: string;
  /** As they were that day: a switch turned since does not change who it reached. */
  switches: Setup['switches'];
}

export interface Written extends Outcome {
  title: string;
  at: string;
  channels: readonly Channel[];
  audience: To;
  saved: readonly Saved[];
}

export type Refusal = 'notAllowed' | 'eventState';

export type EstimateRead = 'calculated' | 'loading' | 'unavailable';

export interface Setup {
  now: string;
  event: { startsAt: string; zone: string; language: Language };
  live: boolean;
  replyBy: string | null;
  /** The day a planner closed replies at once, which is not the day they chose. */
  closedAtOnce?: string;
  /** When each course's meal choices close; null closes with replies. */
  courses: readonly (string | null)[];
  guests: readonly Guest[];
  switches: Readonly<Record<Switch, boolean>>;
  estimates: Readonly<Record<Paid, EstimateRead>>;
  templates: { answers: boolean; page: boolean; before: boolean };
  credits: number;
  /** A first text, from a sender that can take STOP as an answer. */
  textTakesStop: boolean;
  may: { manage: boolean; editReplyBy: boolean };
  went: readonly Went[];
  written: Written;
  connected: boolean;
  refuses: Readonly<Partial<Record<Switch, Refusal>>>;
}

export interface Send {
  guest: Guest;
  dues: readonly Due[];
}

export interface Point {
  message: Message;
  day: string;
  at: number;
  timings: readonly Timing[];
  sends: readonly Send[];
}

export const nowOf = (setup: Setup): number => Date.parse(setup.now);
export const eventDay = ({ event }: Setup): string => wallDay(event.startsAt, event.zone);

export function atTen({ event }: Setup, day: string): number {
  return resolvedInstant(day, SEND_AT, event.zone) ?? Number.NaN;
}

function isAhead(setup: Setup, day: string): boolean {
  const at = atTen(setup, day);

  return at > nowOf(setup) && at < Date.parse(setup.event.startsAt);
}

interface Rule {
  day: string;
  timing: Timing;
  dues: readonly Due[];
}

const rule = (from: string, before: number, timing: Timing, ...dues: Due[]): Rule => ({
  day: addDays(from, -before),
  timing,
  dues,
});

function rulesOf(setup: Setup): Rule[] {
  const { replyBy, courses } = setup;
  const closes = new Set(courses.flatMap((close) => close ?? replyBy ?? []));

  return [
    ...(replyBy == null
      ? [rule(eventDay(setup), 14, 'follow14', 'notSure')]
      : [
          rule(replyBy, 7, 'replies7', 'reply', 'names'),
          rule(replyBy, 3, 'follow3', 'notSure'),
          rule(replyBy, 1, 'replies1', 'reply', 'names'),
        ]),
    ...[...closes].flatMap((close) => [
      rule(close, 7, 'meals7', 'meals'),
      rule(close, 1, 'meals1', 'meals'),
    ]),
  ];
}

/** Only with no reply-by date, no course that closes, and the 14-day follow-up gone: never from what guests answered. */
export function needsReplyBy(setup: Setup): boolean {
  return (
    setup.replyBy == null &&
    setup.courses.every((close) => close == null) &&
    !isAhead(setup, addDays(eventDay(setup), -14))
  );
}

export function isOn(setup: Setup, message: Message): boolean {
  return setup.live && setup.switches[message] && (message === 'before' || !needsReplyBy(setup));
}

function owedBy(guest: Guest): readonly Due[] {
  if (guest.standing === 'noReply') return ['reply'];
  if (guest.standing === 'maybe') return guest.askAgain == null ? ['notSure'] : [];
  if (guest.standing !== 'coming') return [];

  return DUES.filter(
    (due) => (due === 'names' && guest.owesNames) || (due === 'meals' && guest.owesMeals),
  );
}

function asksOn(guest: Guest, day: string): boolean {
  return guest.standing === 'maybe' && guest.askAgain === day;
}

function remindersAhead(setup: Setup): Point[] {
  if (!setup.live) return [];
  const rules = isOn(setup, 'reminders') ? rulesOf(setup) : [];
  const asked = setup.guests
    .filter((guest) => guest.standing === 'maybe' && guest.askAgain !== 'never')
    .flatMap((guest) => guest.askAgain ?? []);
  const days = [...new Set([...rules.map(({ day }) => day), ...asked])]
    .filter((day) => isAhead(setup, day))
    .sort();
  const had = new Map<string, number>();
  for (const { message, to } of setup.went)
    if (message === 'reminders') for (const id of to) had.set(id, (had.get(id) ?? 0) + 1);

  return days.map((day) => {
    const today = rules.filter((one) => one.day === day);
    const sends = setup.guests.flatMap((guest): Send[] => {
      const dues = [
        ...owedBy(guest).filter((due) => today.some(({ dues }) => dues.includes(due))),
        ...(asksOn(guest, day) ? (['requested'] as const) : []),
      ];
      const before = had.get(guest.id) ?? 0;
      if (dues.length === 0 || before >= AT_MOST_PER_EVENT) return [];
      had.set(guest.id, before + 1);

      return [{ guest, dues }];
    });
    const timings = new Set<Timing>(today.map(({ timing }) => timing));
    if (asked.includes(day)) timings.add('requested');

    return {
      message: 'reminders',
      day,
      at: atTen(setup, day),
      timings: TIMINGS.filter((timing) => timings.has(timing)),
      sends,
    };
  });
}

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

function reachedBefore(setup: Setup): readonly Guest[] {
  return setup.guests.filter(
    (guest) => guest.standing === 'coming' && channelsTo(setup, 'before', guest).length > 0,
  );
}

function beforeAhead(setup: Setup): Point[] {
  const day = addDays(eventDay(setup), -1);
  if (!isOn(setup, 'before') || !isAhead(setup, day)) return [];

  return [
    {
      message: 'before',
      day,
      at: atTen(setup, day),
      timings: ['dayBefore'],
      sends: reachedBefore(setup).map((guest) => ({ guest, dues: [] })),
    },
  ];
}

/** Every send still to go. All the counts on these screens are counts of this. */
export function aheadOf(setup: Setup, message: Message): Point[] {
  return message === 'reminders' ? remindersAhead(setup) : beforeAhead(setup);
}

export function waitingOf(setup: Setup, message: Message): number {
  return aheadOf(setup, message).reduce((sum, point) => sum + point.sends.length, 0);
}

export type RailEntry =
  | { kind: 'undated'; message: Message; why: 'noReplyBy' | 'noUpcoming' }
  | { kind: 'send'; point: Point; carriesCard: boolean; next: boolean }
  | { kind: 'marker'; marker: 'repliesClose' | 'event'; day: string };

function repliesCloseAt({ event, replyBy }: Setup): number {
  return replyBy == null
    ? Number.NaN
    : (resolvedInstant(addDays(replyBy, 1), '00:00', event.zone) ?? Number.NaN);
}

/** The day replies closed, where the event is live and no later date has opened them again. */
export function repliesClosedOn(setup: Setup): string | null {
  return setup.live && repliesCloseAt(setup) <= nowOf(setup)
    ? (setup.closedAtOnce ?? setup.replyBy)
    : null;
}

export function withReplyBy({ closedAtOnce: _, ...setup }: Setup, replyBy: string | null): Setup {
  const next = { ...setup, replyBy };

  return repliesClosedOn({ ...next, live: true }) == null
    ? next
    : { ...next, closedAtOnce: wallDay(setup.now, setup.event.zone) };
}

export function railOf(setup: Setup): RailEntry[] {
  const points = MESSAGES.flatMap((message) => aheadOf(setup, message)).sort((a, b) => a.at - b.at);
  const carriers = MESSAGES.map((message) => points.find((point) => point.message === message));
  const undated = MESSAGES.filter((_, at) => carriers[at] == null).map((message): RailEntry => ({
    kind: 'undated',
    message,
    why: setup.live && message === 'reminders' && needsReplyBy(setup) ? 'noReplyBy' : 'noUpcoming',
  }));

  const sends = points.map((point, at): RailEntry => ({
    kind: 'send',
    point,
    carriesCard: carriers.includes(point),
    next: at === 0,
  }));
  const closesAt = repliesCloseAt(setup);
  const closes: RailEntry[] =
    setup.replyBy != null && closesAt > nowOf(setup)
      ? [{ kind: 'marker', marker: 'repliesClose', day: setup.replyBy }]
      : [];
  const before = points.filter(({ at }) => at < closesAt).length;

  return [
    ...undated,
    ...sends.slice(0, before),
    ...closes,
    ...sends.slice(before),
    { kind: 'marker', marker: 'event', day: eventDay(setup) },
  ];
}

export type State = 'plainOff' | 'off' | 'on';

export function stateOf(setup: Setup, message: Message): State {
  if (!setup.live) return 'plainOff';

  return isOn(setup, message) ? 'on' : 'off';
}

export type Control = 'plainOff' | 'setDate' | 'needsDate' | 'readOnly' | 'switch';

export function controlOf(setup: Setup, message: Message): Control {
  if (!setup.live) return 'plainOff';
  if (message === 'reminders' && needsReplyBy(setup))
    return setup.may.editReplyBy ? 'setDate' : 'needsDate';

  return setup.may.manage ? 'switch' : 'readOnly';
}

export interface SavedAsk {
  day: string;
  count: number;
}

export function savedAsksOf(setup: Setup): SavedAsk[] {
  return remindersAhead(setup).flatMap(({ day, sends }) => {
    const count = sends.filter((send) => send.dues.includes('requested')).length;

    return count === 0 ? [] : [{ day, count }];
  });
}

export interface Cancelled extends SavedAsk {
  timings: readonly Timing[];
}

export interface OffQuestion {
  message: Message;
  sends: readonly Cancelled[];
  stays: Message | null;
  saved: readonly SavedAsk[];
}

/** What turning a message off would cancel as things stand now; null turns it off with no question. */
export function offQuestion(setup: Setup, message: Message): OffQuestion | null {
  const other: Message = message === 'reminders' ? 'before' : 'reminders';
  const sends = aheadOf(setup, message).flatMap(({ day, timings, sends: all }) => {
    const count = all.filter((send) => !send.dues.includes('requested')).length;

    return count === 0
      ? []
      : [{ day, count, timings: timings.filter((timing) => timing !== 'requested') }];
  });
  if (!isOn(setup, message) || sends.length === 0) return null;

  return {
    message,
    sends,
    stays: isOn(setup, other) ? other : null,
    saved: message === 'reminders' ? savedAsksOf(setup) : [],
  };
}

export const cancelledBy = (question: OffQuestion): number =>
  question.sends.reduce((sum, send) => sum + send.count, 0);
