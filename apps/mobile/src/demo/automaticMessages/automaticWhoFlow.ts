import { type Show, showAfter } from '@soirely/domain';

import { type Channel, CHANNELS } from '../writeToGuests/writeRules.ts';
import { WRITER } from '../writeToGuests/writeSample.ts';
import type { Flow } from './automaticFlow.ts';
import { channelsGone } from './automaticPaid.ts';
import {
  type Audience,
  type Found,
  type Receipt,
  audienceOf,
  foundBetween,
  holds,
  onPageOnly,
  reachedBy,
  sentOf,
  updatesTo,
  withOutcome,
} from './automaticReceipt.ts';
import type { Setup } from './automaticRules.ts';
import { withChanges } from './automaticSample.ts';
import type { Meanwhile, OpensAt } from './automaticStates.ts';

export type Pressed = 'send' | 'tell' | 'untell';

export interface Resend {
  /** What the card takes its room for, once: a room that grew with what the last check found would move Send under the finger. */
  opened: Setup;
  ticked: readonly Channel[];
  /** What the card says: whom the channels it was last counted for tell. */
  says: Audience;
  /** Another each time the card says something else. A Send counts only where it was pressed and let go on the same one. */
  saying: number;
  waits: { for: 'count' | 'check'; key: number } | null;
  found: Found | null;
  /** What came last moved what is pressed: a notice that came or went, or the review itself in the list's place. */
  moved: boolean;
  namesAll: boolean;
}

export interface Who {
  receipt: Receipt;
  from: OpensAt['from'];
  picked: Show | null;
  offers: string | null;
  waits: { pressed: Pressed; guest: string; key: number } | null;
  refused: string | null;
  resend: Resend | null;
}

/** What a press came to, for the screen reader and the focus: that stays where the planner has gone since, once the press is `past`. */
export type WhoLanded =
  | { pressed: Pressed; guest: string; went: boolean; past?: true }
  | { pressed: 'sendAll'; count: number };

export type WhoAct =
  | { do: 'open'; receipt: Receipt; from: OpensAt['from'] }
  | { do: 'show'; show: Show }
  | { do: 'press'; pressed: Pressed; guest: string }
  | { do: 'notNow' }
  | { do: 'resend' | 'resendBack' | 'namesAll' }
  | { do: 'tick'; channel: Channel }
  | { do: 'sendAll'; saying: number }
  | { do: 'comes'; key: number };

export function openedAt(setup: Setup, opens: OpensAt | undefined): Who | null {
  if (opens == null) return null;
  const who: Who = {
    receipt: opens.receipt,
    from: opens.from,
    picked: opens.show ?? null,
    offers: opens.offers ?? null,
    waits: null,
    refused: opens.refused === true ? (opens.offers ?? null) : null,
    resend: null,
  };

  return opens.resend == null ? who : { ...who, resend: resendOf(setup, who, opens.resend.by) };
}

function audienceBy(setup: Setup, { receipt }: Who, ticked: readonly Channel[]): Audience | null {
  const sent = sentOf(setup, receipt);

  return sent == null ? null : audienceOf(setup, sent, ticked);
}

function resendOf(setup: Setup, who: Who, by?: readonly Channel[]): Resend | null {
  const sent = sentOf(setup, who.receipt);
  if (sent == null) return null;
  const sentBy = 'channels' in sent ? sent.channels : channelsGone(setup, sent);
  const starts: readonly Channel[] = onPageOnly(sent) ? ['email'] : sentBy;
  const says = [by ?? starts, CHANNELS]
    .map((ticked) => audienceOf(setup, sent, ticked))
    .find(({ people }) => people.length > 0);

  return says == null
    ? null
    : {
        opened: setup,
        ticked: says.ticked,
        says,
        saying: 0,
        waits: null,
        found: null,
        moved: false,
        namesAll: false,
      };
}

const without = (ticked: readonly Channel[], channel: Channel) =>
  ticked.filter((one) => one !== channel);

/** A channel stays ticked while it alone tells anybody: only the last check leaves a resend to nobody. */
export function isHeld(setup: Setup, who: Who, channel: Channel): boolean {
  const sent = sentOf(setup, who.receipt);

  return sent != null && holds(setup, sent, who.resend?.ticked ?? [], channel);
}

/** Whether any of the channels, ticked or not, could tell one of those it is about. */
export const canBeChosen = (setup: Setup, who: Who): boolean =>
  (audienceBy(setup, who, CHANNELS)?.people.length ?? 0) > 0;

const withWho = (flow: Flow, who: Partial<Who>): Flow =>
  flow.who == null ? flow : { ...flow, who: { ...flow.who, ...who } };
const withResend = (flow: Flow, resend: Partial<Resend>): Flow =>
  flow.who?.resend == null ? flow : withWho(flow, { resend: { ...flow.who.resend, ...resend } });
const withSetup = (flow: Flow, setup: Setup): Flow => ({
  ...flow,
  live: { ...flow.live, setup },
});

export function stepWho(flow: Flow, act: WhoAct): Flow {
  const { setup } = flow.live;
  const { who } = flow;
  if (act.do === 'open') {
    const left = leaveWho(flow);

    return { ...left, layer: null, who: openedAt(left.live.setup, act) };
  }
  if (who == null) return flow;
  const { resend } = who;
  const key = flow.reads + 1;
  switch (act.do) {
    case 'show':
      return { ...withWho(flow, { picked: act.show }), layer: null };
    case 'press':
      return who.waits?.guest === act.guest || !canPress(setup, who, act)
        ? flow
        : {
            ...withWho(landed(flow), {
              waits: { pressed: act.pressed, guest: act.guest, key },
              refused: null,
            }),
            reads: key,
          };
    case 'notNow':
      return who.waits != null ? flow : withWho(flow, { offers: null, refused: null });
    case 'resend': {
      const now = landed(flow);
      const opens = setup.may.manage && now.who != null ? resendOf(now.live.setup, now.who) : null;

      return opens == null
        ? now
        : { ...withWho(now, { resend: { ...opens, moved: true } }), whoLanded: null };
    }
    case 'resendBack':
      return withWho(flow, { resend: null });
    case 'namesAll':
      return withResend(flow, { namesAll: true });
    case 'tick': {
      if (resend == null || resend.waits?.for === 'check' || isHeld(setup, who, act.channel))
        return flow;
      const ticked = resend.ticked.includes(act.channel)
        ? without(resend.ticked, act.channel)
        : CHANNELS.filter((one) => one === act.channel || resend.ticked.includes(one));

      return { ...withResend(flow, { ticked, waits: { for: 'count', key } }), reads: key };
    }
    case 'sendAll':
      return resend == null ||
        resend.waits != null ||
        act.saying !== resend.saying ||
        resend.says.people.length === 0
        ? flow
        : { ...withResend(flow, { waits: { for: 'check', key } }), reads: key };
    case 'comes':
      if (who.waits?.key === act.key) return landOne(flow, who, who.waits);
      if (resend == null || resend.waits?.key !== act.key) return flow;

      return resend.waits.for === 'count' ? count(flow, who, resend) : check(flow, who, resend);
  }
}

function landed(flow: Flow): Flow {
  const { who } = flow;
  if (who?.waits == null) return flow;
  const now = landOne(flow, who, who.waits);

  return now.whoLanded == null || now.whoLanded.pressed === 'sendAll'
    ? now
    : { ...now, whoLanded: { ...now.whoLanded, past: true } };
}

/** What was pressed on a guest's row still goes, and nobody is told of it: its page is no longer there. */
export function leaveWho(flow: Flow): Flow {
  const last = landed(flow);

  return last.who == null ? last : { ...last, who: null, whoLanded: null };
}

function canPress(
  setup: Setup,
  who: Who,
  { pressed, guest }: { pressed: Pressed; guest: string },
): boolean {
  if (!setup.may.manage) return false;
  const told = guest in (sentOf(setup, who.receipt)?.told ?? {});

  return pressed === 'send' ? who.offers === guest : pressed === 'untell' ? told : !told;
}

function withFilterKept(flow: Flow): Flow {
  const { who, live } = flow;
  const sent = who == null ? null : sentOf(live.setup, who.receipt);
  if (who?.picked == null || sent == null) return flow;

  return withWho(flow, { picked: showAfter(reachedBy(live.setup, sent), who.picked) });
}

function landOne(flow: Flow, who: Who, { pressed, guest }: NonNullable<Who['waits']>): Flow {
  const { setup } = flow.live;
  const sent = sentOf(setup, who.receipt);
  const to = setup.guests.find(({ id }) => id === guest);
  if (sent == null || to == null) return withWho(flow, { waits: null });
  if (pressed === 'send' && (flow.losesSend || !setup.connected))
    return {
      ...withWho(flow, { waits: null, refused: guest }),
      whoLanded: { pressed, guest, went: false },
      losesSend: false,
    };
  const at = new Date(setup.now).toISOString();
  const ways = updatesTo(sent, to).map((one): Channel => (one === 'phoneAdded' ? 'sms' : 'email'));
  const next = withOutcome(setup, who.receipt, ({ again = [], told = {} }) => {
    if (pressed === 'send')
      return { again: [...again, ...ways.map((channel) => ({ guest, channel, at }))] };
    const { [guest]: _, ...others } = told;

    return { told: pressed === 'tell' ? { ...told, [guest]: { by: WRITER, at } } : others };
  });

  return withFilterKept({
    ...withWho(withSetup(flow, next), {
      waits: null,
      offers: who.offers === guest ? null : who.offers,
    }),
    whoLanded: { pressed, guest, went: true },
  });
}

function count(flow: Flow, who: Who, resend: Resend): Flow {
  const says = audienceBy(flow.live.setup, who, resend.ticked);

  if (says == null) return flow;
  // Still nobody: what the last check found stands, and is not said again.
  if (says.people.length === 0) return withResend(flow, { says, waits: null });

  return withResend(flow, {
    says,
    saying: resend.saying + 1,
    waits: null,
    found: null,
    moved: resend.found != null,
  });
}

/** The last look before anything goes: where the people or the cost are not what the card says, nothing does. */
function check(flow: Flow, who: Who, resend: Resend): Flow {
  const setup = later(flow.live.setup, who.receipt, flow.meanwhile);
  const now = audienceBy(setup, who, resend.ticked);
  if (now == null) return flow;
  const known = { ...withSetup(flow, setup), meanwhile: null };
  const found = foundBetween(resend.says, now);
  if (found != null)
    return withResend(known, {
      // With nobody left Send is gone, and its room is taken again for when it is back.
      opened: now.people.length === 0 ? setup : resend.opened,
      says: now,
      saying: resend.saying + 1,
      waits: null,
      found,
      moved: true,
    });
  const at = new Date(setup.now).toISOString();
  const listed = new Set(setup.guests.map(({ id }) => id));
  const rows = now.people.filter(({ id }) => listed.has(id));
  const more = now.people.length - rows.length;
  const again = rows.flatMap(({ id, by }) =>
    by.map((channel) => ({
      guest: id,
      channel,
      at,
      held: now.waits.some((one) => one.id === id && one.channel === channel),
    })),
  );

  return withFilterKept({
    ...withWho(
      withSetup(known, {
        ...withOutcome(setup, who.receipt, (was) => ({
          again: [...(was.again ?? []), ...again],
          ...(more > 0 && { more: { count: more, group: 'inProgress' } }),
        })),
        credits: now.after,
      }),
      { resend: null, offers: null, refused: null },
    ),
    whoLanded: { pressed: 'sendAll', count: now.people.length },
  });
}

function later(setup: Setup, receipt: Receipt, meanwhile: Meanwhile | null): Setup {
  if (meanwhile == null) return setup;
  const { changes = {}, confirms = [] } = meanwhile;

  return withOutcome(
    { ...setup, guests: withChanges(setup.guests, changes) },
    receipt,
    ({ missed = {} }) => ({
      missed: Object.fromEntries(Object.entries(missed).filter(([id]) => !confirms.includes(id))),
    }),
  );
}

export const checked = (flow: Flow): Flow =>
  flow.who?.resend == null ? flow : check(flow, flow.who, flow.who.resend);
