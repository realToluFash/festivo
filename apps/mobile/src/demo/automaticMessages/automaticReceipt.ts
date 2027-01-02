import type { GuestMessageDelivery } from '@soirely/api-client';
import { type AddressUpdate, type WhoItReached, whoItReached } from '@soirely/domain';

import { notReached } from '../../kit/whoReached.ts';
import { CREDITS_EACH, type Channel, CHANNELS, coverageOf } from '../writeToGuests/writeRules.ts';
import { byName } from '../writeToGuests/writeSample.ts';
import {
  type Guest,
  type Outcome,
  type Setup,
  type Went,
  type Written,
  atTen,
  channelsTo,
  nowOf,
} from './automaticRules.ts';

export type Receipt = 'before' | 'written';
type Sent = Went | Written;

const isWent = (sent: Sent): sent is Went => 'message' in sent;

export function sentOf(setup: Setup, receipt: Receipt): Sent | null {
  if (receipt === 'before') return setup.went.find(({ message }) => message === 'before') ?? null;

  return Date.parse(setup.written.at) <= nowOf(setup) ? setup.written : null;
}

export function withOutcome(
  setup: Setup,
  receipt: Receipt,
  change: (was: Outcome) => Partial<Outcome>,
): Setup {
  if (receipt === 'written')
    return { ...setup, written: { ...setup.written, ...change(setup.written) } };

  return {
    ...setup,
    went: setup.went.map((went) =>
      went.message === 'before' ? { ...went, ...change(went) } : went,
    ),
  };
}

export const sentAt = (setup: Setup, sent: Sent): number =>
  isWent(sent) ? atTen(setup, sent.day) : Date.parse(sent.at);

const asOf = (sent: Outcome, guest: Guest): Guest => ({ ...guest, ...sent.had?.[guest.id] });
const againTo = ({ again = [] }: Outcome, { id }: Guest) =>
  again.filter(({ guest }) => guest === id);

function waysOf(setup: Setup, sent: Sent, then: Guest): readonly Channel[] {
  if (isWent(sent)) return channelsTo({ ...setup, switches: sent.switches }, sent.message, then);

  return againBy(setup, then, sent.channels);
}

/** What a guest can be sent now by the channels ticked: one text at most, by WhatsApp where they take it. */
export function againBy({ templates }: Setup, guest: Guest, ticked: readonly Channel[]): Channel[] {
  const by = (channel: Channel) => ticked.includes(channel);
  const chats = by('whatsapp') && guest.mobile && guest.whatsApp && templates.before;

  return [
    ...(by('email') && guest.email != null && !guest.emailStopped ? (['email'] as const) : []),
    ...(chats ? (['whatsapp'] as const) : by('sms') && guest.mobile ? (['sms'] as const) : []),
  ];
}

function linesTo(setup: Setup, sent: Sent, at: string, guest: Guest): GuestMessageDelivery[] {
  const then = asOf(sent, guest);
  const line = (channel: Channel, more: Partial<GuestMessageDelivery>): GuestMessageDelivery => ({
    guestId: guest.id,
    name: guest.name,
    channel,
    state: 'delivered',
    reason: null,
    code: null,
    at,
    ...more,
  });
  const again = againTo(sent, guest).map(({ channel, held, at }) =>
    line(channel, held ? { state: 'queued', held: 'credits', at } : { state: 'sent', at }),
  );
  const first = waysOf(setup, sent, then).map((channel) =>
    line(channel, sent.missed?.[guest.id]?.[channel] ?? {}),
  );
  if (first.length > 0) return [...first, ...again];
  const none = { state: 'not_sent', reason: 'no_address', at: null } as const;
  const lacked = [
    ...(then.email == null ? (['email'] as const) : []),
    ...(then.mobile ? [] : (['sms'] as const)),
  ].filter((channel) => !again.some((one) => (one.channel === 'email') === (channel === 'email')));
  if (again.length > 0) return [...again, ...lacked.map((channel) => line(channel, none))];
  if (!isWent(sent))
    return whyNot(sent.channels, then).map((one) => line(one.channel, { ...none, ...one }));

  return [line('email', { ...none, lackedPhone: !then.mobile })];
}

type Why = Pick<GuestMessageDelivery, 'channel' | 'reason'> & { lackedPhone?: boolean };

/** Why none of the channels a planner chose tells this guest, as the API records it for each. */
function whyNot(channels: readonly Channel[], { email, mobile }: Guest): Why[] {
  const byEmail: Why =
    email == null
      ? { channel: 'email', reason: 'no_address', lackedPhone: !mobile }
      : { channel: 'email', reason: 'unsubscribed' };
  const byWhatsApp: Why = {
    channel: 'whatsapp',
    reason: mobile ? 'no_whatsapp_consent' : 'no_address',
  };

  return channels.flatMap((channel) => {
    if (channel === 'email') return [byEmail];
    if (channel === 'sms') return [{ channel, reason: 'no_address' }];

    return channels.includes('sms') ? [] : [byWhatsApp];
  });
}

/** Every line of what a message came to, guest by guest. All the counts of who it reached are counts of this. */
export function deliveriesOf(setup: Setup, sent: Sent): GuestMessageDelivery[] {
  const at = new Date(sentAt(setup, sent)).toISOString();

  return byName(setup.guests.filter(({ id }) => sent.to.includes(id))).flatMap((guest) =>
    linesTo(setup, sent, at, guest),
  );
}

/** Whom only their email address was missing for: nobody tried their phone. */
export const noEmailIn = (sent: Sent, deliveries: readonly GuestMessageDelivery[]): string[] =>
  deliveries
    .filter((one) => isWent(sent) || (emailAlone(sent) && one.lackedPhone === false))
    .map(({ guestId }) => guestId);

const emailAlone = ({ channels }: Written) => channels.length === 1 && channels[0] === 'email';

export const onPageOnly = (sent: Sent): boolean => !isWent(sent) && sent.channels.length === 0;

/** Whom a message went to by no channel at all: it is on their page. */
export function untoldBy(setup: Setup, sent: Sent): { guestId: string; name: string }[] {
  if (!onPageOnly(sent)) return [];

  return byName(setup.guests.filter(({ id }) => sent.to.includes(id))).map(({ id, name }) => ({
    guestId: id,
    name,
  }));
}

export function reachedBy(setup: Setup, sent: Sent): WhoItReached<GuestMessageDelivery> {
  const deliveries = deliveriesOf(setup, sent);

  return whoItReached(deliveries, {
    now: nowOf(setup),
    ...(sent.told && { told: sent.told }),
    noEmail: noEmailIn(sent, deliveries),
    untold: untoldBy(setup, sent),
  });
}

/** Whether it is still going to anybody: a text that waits for credits is not. */
export const isOnItsWay = (setup: Setup, sent: Sent): boolean =>
  reachedBy(setup, sent).groups.some(
    ({ group, guests }) => group === 'inProgress' && guests.length > 0,
  );

export function updatesTo(sent: Sent, guest: Guest): AddressUpdate[] {
  const then = asOf(sent, guest);
  const again = againTo(sent, guest);
  const mailed = again.some(({ channel }) => channel === 'email');
  const texted = again.some(({ channel }) => channel !== 'email');
  const bounced = sent.missed?.[guest.id]?.email?.state === 'bounced';

  return [
    ...(!mailed && bounced && guest.email !== then.email ? (['emailChanged'] as const) : []),
    ...(!mailed && then.email == null && guest.email != null ? (['emailAdded'] as const) : []),
    ...(!texted && !then.mobile && guest.mobile ? (['phoneAdded'] as const) : []),
  ];
}

const ON_ITS_WAY = ['inProgress', 'held'];

/** Whom it has not reached and nothing is on its way to, with what they had when it went. */
function leftBy(setup: Setup, sent: Sent): { guest: Guest; unsure: boolean }[] {
  const { groups } = reachedBy(setup, sent);
  const groupOf = new Map(
    groups.flatMap(({ group, guests }) => guests.map(({ guestId }) => [guestId, group] as const)),
  );

  return byName(setup.guests).flatMap((guest) => {
    const group = groupOf.get(guest.id);
    if (group == null || !notReached(group) || ON_ITS_WAY.includes(group)) return [];

    return [{ guest, unsure: group === 'notConfirmed' }];
  });
}

/** An address that bounced takes nothing more until it is changed. */
function takes(setup: Setup, sent: Sent, guest: Guest, ticked: readonly Channel[]): Channel[] {
  const dead =
    sent.missed?.[guest.id]?.email?.state === 'bounced' && guest.email === asOf(sent, guest).email;

  return againBy(setup, guest, ticked).filter((channel) => !dead || channel !== 'email');
}

export const canBeTold = (setup: Setup, sent: Sent): string[] =>
  leftBy(setup, sent)
    .filter(({ guest }) => takes(setup, sent, guest, CHANNELS).length > 0)
    .map(({ guest }) => guest.id);

export interface Audience {
  ticked: readonly Channel[];
  people: readonly { id: string; name: string; by: readonly Channel[]; unsure: boolean }[];
  left: readonly { id: string; name: string; why: 'neither' | 'noEmail' | 'noPhone' }[];
  uses: number;
  after: number;
  /** What the credits left do not cover. */
  waits: readonly { id: string; channel: Channel }[];
}

const moreOf = ({ more }: Sent) =>
  Array.from({ length: more?.group === 'notConfirmed' ? more.count : 0 }, (_, at) => `more.${at}`);

/** Whom a resend by the channels ticked tells now, whom it still cannot, and what it takes. */
export function audienceOf(setup: Setup, sent: Sent, ticked: readonly Channel[]): Audience {
  const all = leftBy(setup, sent).map(({ guest, unsure }) => ({
    ...guest,
    unsure,
    by: takes(setup, sent, guest, ticked),
  }));
  const people = all.filter(({ by }) => by.length > 0);
  const why = ({ email, mobile }: Guest) =>
    email != null ? 'noPhone' : mobile ? 'noEmail' : 'neither';
  const left = all
    .filter(({ by }) => by.length === 0)
    .map((guest) => ({ id: guest.id, name: guest.name, why: why(guest) }) as const);
  const told = (channel: Channel) => {
    const ids = new Set(people.filter(({ by }) => by.includes(channel)).map(({ id }) => id));

    return setup.guests.filter(({ id }) => ids.has(id));
  };
  const { used, waits } = coverageOf(
    { sms: told('sms'), whatsapp: told('whatsapp') },
    setup.credits,
    setup.guests,
  );
  const more = moreOf(sent);
  const texted = ticked.includes('sms') ? more : [];
  const uses = used + texted.length * CREDITS_EACH;

  return {
    ticked,
    people: [
      ...people.map(({ id, name, by, unsure }) => ({ id, name, by, unsure })),
      ...texted.map((id) => ({ id, name: '', by: ['sms'] as const, unsure: true })),
    ],
    // Whom another channel would tell stands before whom none can.
    left: [
      ...left.filter((one) => one.why !== 'neither'),
      ...(texted.length > 0 ? [] : more).map((id) => ({ id, name: '', why: 'noEmail' as const })),
      ...left.filter((one) => one.why === 'neither'),
    ],
    uses,
    after: setup.credits - uses,
    waits: waits.map(({ person, channel }) => ({ id: person.id, channel })),
  };
}

const reach = (setup: Setup, sent: Sent, ticked: readonly Channel[]): number =>
  audienceOf(setup, sent, ticked).people.length;

/** Whether the resend tells somebody now and nobody without this channel. */
export const holds = (
  setup: Setup,
  sent: Sent,
  ticked: readonly Channel[],
  channel: Channel,
): boolean =>
  ticked.includes(channel) &&
  reach(setup, sent, ticked) > 0 &&
  reach(
    setup,
    sent,
    ticked.filter((one) => one !== channel),
  ) === 0;

export interface Held {
  channel: Channel;
  guests: number;
  /** Each of the others that could tell somebody, by itself. */
  others: readonly Channel[];
}

/** The channel that has to stay by what the card says, so that its line, the names and the cost change together. */
export function heldIn(setup: Setup, sent: Sent, { ticked, people }: Audience): Held | null {
  const channel = ticked.find((one) => holds(setup, sent, ticked, one));
  if (channel == null) return null;

  return {
    channel,
    guests: people.length,
    others: CHANNELS.filter((one) => one !== channel && reach(setup, sent, [one]) > 0),
  };
}

/** The most the card names of those who get it now, and of those it no longer goes to. */
export const NAMED = 2;

export interface Found {
  added: readonly string[];
  removed: readonly string[];
  /** What it was to cost, where it costs another number of credits now. */
  was: number | null;
}

/** Whether the card counts whom it goes to by now, and gives their names on a sheet: too many to name in either group. */
export const isCounted = ({ people }: Audience, { added, removed }: Found): boolean =>
  added.length + removed.length > 0 && Math.max(people.length, removed.length) > NAMED;

export function foundBetween(shown: Audience, now: Audience): Found | null {
  const lacks = ({ people }: Audience) => {
    const ids = new Set(people.map(({ id }) => id));

    return ({ id }: { id: string }) => !ids.has(id);
  };
  const names = (people: Audience['people']) => people.map(({ name }) => name);
  const added = names(now.people.filter(lacks(shown)));
  const removed = names(shown.people.filter(lacks(now)));
  const was = shown.uses === now.uses ? null : shown.uses;

  return added.length + removed.length === 0 && was == null ? null : { added, removed, was };
}
