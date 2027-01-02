import {
  COUNTDOWN_SECONDS,
  MESSAGE_MAXIMUM,
  SUBJECT_MAXIMUM,
  visibleLength,
} from '@soirely/domain';

import type { Outcome } from '../automaticMessages/automaticRules.ts';
import {
  type Channel,
  type Check,
  type Condition,
  type Notice,
  type Person,
  type Saved,
  type To,
  CHANNELS,
  EVERYONE,
  asksMeals,
  audienceOf,
  checkOf,
  chosenAlone,
  conditionsOf,
  isBlank,
  sameTo,
} from './writeRules.ts';

/** What the box holds. `wire` is the message with its tokens as the API carries them. */
export interface Written {
  to: To;
  title: string;
  wire: string;
  channels: readonly Channel[];
}

export const FRESH: Written = { to: EVERYONE, title: '', wire: '', channels: ['email'] };

export interface Draft {
  id: string;
  written: Written;
}

export interface Message {
  id: string;
  state: 'counting' | 'sent' | 'scheduled';
  written: Written;
  left: number;
  goesAt: string | null;
  sentAt: string | null;
  people: number;
  reached: number;
  onItsWay: boolean;
  told: readonly Channel[];
  waits: readonly Notice[];
  /** Whom it went to and what each was sent, once it has gone. */
  outcome: Outcome | null;
  /** Its place among the messages that have gone, from 1: the list puts the newest first, the queue the oldest. */
  turn: number;
  /** What Cancel puts back: the box as it was, its row in the list, or the message as it was scheduled. */
  cameFrom: { written: Written; draft: string | null; scheduled: Message | null };
}

export type Page =
  | { kind: 'list' | 'waiting' }
  /** `asked`: opened by another page, for one message, and not yet closed. */
  | { kind: 'compose'; asked?: true }
  | { kind: 'message'; id: string };
export type Sheet = 'to' | 'insert' | 'as' | 'check' | 'when' | 'leaving' | 'cancelling';
export type Problem = 'title' | 'message' | 'nobody' | 'choose' | 'meals';

export interface Flow {
  people: readonly Person[];
  added: readonly Person[];
  saved: readonly Saved[];
  /** Whether the host may read the event's menus and guests, which the meal condition needs. */
  readsMeals: boolean;
  balance: number;
  page: Page;
  written: Written;
  draft: string | null;
  scheduled: Message | null;
  sheet: Sheet | null;
  previewing: boolean;
  previewAs: string | null;
  problem: Problem | null;
  refusals: number;
  refused: boolean;
  drafts: readonly Draft[];
  messages: readonly Message[];
  /** Counts the Cancels, so that one said twice is still read out twice. */
  cancelled: number;
  made: number;
}

/** The event's guests as they were last read, and whether anything can be sent to them. */
export type Guests = Pick<Flow, 'people' | 'added' | 'refusals'>;

export type Act =
  | { do: 'new' | 'close' | 'list' | 'waiting' | 'send' | 'edit' | 'keep' | 'tick' }
  | { do: 'write'; part: Partial<Written> }
  | { do: 'sheet'; sheet: Sheet | null }
  | { do: 'preview'; on: boolean }
  | { do: 'previewAs'; id: string }
  | { do: 'counted'; guests: Guests }
  | { do: 'openDraft' | 'openMessage' | 'cancel' | 'drop' | 'change' | 'sendNow'; id: string }
  | { do: 'confirm'; at: string; without: readonly Channel[] | null }
  | { do: 'schedule' | 'move'; goesAt: string }
  | { do: 'save'; id: string; name: string; conditions: Saved['conditions'] }
  | { do: 'rename'; id: string; name: string }
  | { do: 'forget'; id: string }
  | {
      do: 'heard';
      id: string;
      outcome: Outcome;
      reached: number;
      onItsWay: boolean;
      credits: number;
    };

export function startFlow(part: Partial<Flow> & Pick<Flow, 'people' | 'added' | 'saved'>): Flow {
  return {
    readsMeals: true,
    balance: 0,
    page: { kind: 'list' },
    written: FRESH,
    draft: null,
    scheduled: null,
    sheet: null,
    previewing: false,
    previewAs: null,
    problem: null,
    refusals: 0,
    refused: false,
    drafts: [],
    messages: [],
    cancelled: 0,
    made: 0,
    ...part,
  };
}

export function nextSavedId(flow: Flow): string {
  return `saved-${flow.made + 1}`;
}

export function hasWords(written: Written): boolean {
  return !isBlank(written.title) || !isBlank(written.wire);
}

/** Close on a message another page asked for goes back there while nothing is written, as nothing would be left in the box to show. */
export function goesBack({ page, written }: Flow): boolean {
  return page.kind === 'compose' && page.asked === true && !hasWords(written);
}

export function maySend(written: Written): boolean {
  return !isBlank(written.wire);
}

/** It asks who owes a meal choice, and its host may no longer read that: nobody is counted, named or sent to. */
export function mealsLost(flow: Flow, to: To = flow.written.to): boolean {
  return !flow.readsMeals && asksMeals(conditionsOf(to, flow.saved));
}

export function usableSaved({ readsMeals, saved }: Flow): readonly Saved[] {
  return readsMeals
    ? saved
    : saved.filter(({ id }) => !asksMeals(conditionsOf({ kind: 'saved', id }, saved)));
}

export function writtenTo(flow: Flow, written: Written = flow.written): readonly Person[] {
  if (mealsLost(flow, written.to)) return [];

  return audienceOf(flow.people, written.to, flow.saved);
}

/** The full name of the one guest it is to, where a host ticked that guest and nobody else. */
export function nameAlone({ people, written }: Pick<Flow, 'people' | 'written'>): string | null {
  return chosenAlone(people, written.to)?.name || null;
}

export function checkFor(flow: Flow, written: Written = flow.written): Check {
  return checkOf(writtenTo(flow, written), written.channels, flow.balance, flow.added);
}

/** An edit that leaving would lose: a new message is kept as a draft, however it is left. */
export function unsaved({ page, scheduled, written }: Flow): boolean {
  return (
    page.kind === 'compose' &&
    scheduled != null &&
    (written.title !== scheduled.written.title || written.wire !== scheduled.written.wire)
  );
}

/** What keeps Send from opening the check, the first one down the page first. */
export function problemOf(flow: Flow): Problem | null {
  const { to, title, wire } = flow.written;
  if (to.kind === 'chosen' && to.ids.length === 0) return 'choose';
  if (mealsLost(flow)) return 'meals';
  if (writtenTo(flow).length === 0) return 'nobody';
  if (visibleLength(title.trim()) > SUBJECT_MAXIMUM) return 'title';

  return visibleLength(wire.trim()) > MESSAGE_MAXIMUM ? 'message' : null;
}

export function heldNotices(flow: Flow): readonly (Notice & { message: Message })[] {
  return flow.messages
    .filter((one) => one.state === 'sent')
    .sort((one, other) => one.turn - other.turn)
    .flatMap((message) => message.waits.map((notice) => ({ ...notice, message })));
}

export function doneMessages(flow: Flow): readonly Message[] {
  return flow.messages
    .filter((one) => one.state === 'sent')
    .sort((one, other) => other.turn - one.turn);
}

/** What there is to do is at a message's foot: Cancel, for its ten seconds, or the way to the notices that wait. */
export function opensAtEnd({ state, waits }: Message): boolean {
  return state === 'counting' || waits.length > 0;
}

/** The open message goes to the list as one row: its own where it came from one, none where it is blank. */
function put(flow: Flow): Flow {
  if (flow.page.kind !== 'compose') return flow;
  const { written, draft, scheduled } = flow;
  const shut: Flow = {
    ...flow,
    written: FRESH,
    draft: null,
    scheduled: null,
    sheet: null,
    previewing: false,
    problem: null,
    refused: false,
  };
  if (scheduled != null) return shut;
  if (!hasWords(written)) return { ...shut, drafts: flow.drafts.filter((one) => one.id !== draft) };
  if (draft != null)
    return {
      ...shut,
      drafts: flow.drafts.map((one) => (one.id === draft ? { ...one, written } : one)),
    };

  return {
    ...shut,
    made: flow.made + 1,
    drafts: [{ id: `draft-${flow.made + 1}`, written }, ...flow.drafts],
  };
}

/** The event's messages with the box shut: what was written in it is a draft, however the page is left. */
export function shut(flow: Flow): Pick<Flow, 'drafts' | 'messages' | 'made' | 'balance'> {
  const { drafts, messages, made, balance } = put(flow);

  return { drafts, messages, made, balance };
}

function withMessage(flow: Flow, message: Message): readonly Message[] {
  return flow.messages.some((one) => one.id === message.id)
    ? flow.messages.map((one) => (one.id === message.id ? message : one))
    : [message, ...flow.messages];
}

function gone(flow: Flow, message: Message): Flow {
  return {
    ...flow,
    page: { kind: 'message', id: message.id },
    written: FRESH,
    draft: null,
    scheduled: null,
    sheet: null,
    previewing: false,
    problem: null,
    refused: false,
    drafts: flow.drafts.filter((one) => one.id !== flow.draft),
    messages: withMessage(flow, message),
    made: flow.made + 1,
  };
}

function blankMessage(flow: Flow): Message {
  return {
    id: flow.scheduled?.id ?? `message-${flow.made + 1}`,
    state: 'counting',
    written: flow.written,
    left: COUNTDOWN_SECONDS,
    goesAt: null,
    sentAt: null,
    people: writtenTo(flow).length,
    reached: 0,
    onItsWay: false,
    told: [],
    waits: [],
    outcome: null,
    turn: 0,
    cameFrom: { written: flow.written, draft: flow.draft, scheduled: flow.scheduled },
  };
}

/** The credits are taken when it goes, not when Send is pressed: a cancelled message uses none. */
export function sent(flow: Flow, message: Message): { message: Message; used: number } {
  const { plan, coverage, people } = checkFor(flow, message.written);
  const missed = coverage.waits.map(({ person, channel }) => [
    person.id,
    { [channel]: { state: 'queued', held: 'credits' } as const },
  ]);
  const goes = coverage.goes.map((notice) => notice.channel);
  const reached = new Set([...plan.email, ...coverage.goes.map((notice) => notice.person)]);

  return {
    used: coverage.used,
    message: {
      ...message,
      state: 'sent',
      left: 0,
      people,
      reached: reached.size,
      told: CHANNELS.filter((channel) =>
        channel === 'email' ? plan.email.length > 0 : goes.includes(channel),
      ),
      waits: coverage.waits,
      outcome: {
        to: writtenTo(flow, message.written).map(({ id }) => id),
        missed: Object.fromEntries(missed),
      },
      turn: Math.max(0, ...flow.messages.map((one) => one.turn)) + 1,
    },
  };
}

function tick(flow: Flow): Flow {
  let next = flow;
  for (const message of [...flow.messages].reverse()) {
    if (message.state !== 'counting') continue;
    if (message.left > 1) {
      next = { ...next, messages: withMessage(next, { ...message, left: message.left - 1 }) };
      continue;
    }
    const went = sent(next, message);
    next = {
      ...next,
      balance: next.balance - went.used,
      messages: withMessage(next, went.message),
    };
  }

  return next;
}

function cancel(flow: Flow, id: string): Flow {
  const message = flow.messages.find((one) => one.id === id);
  if (message?.state !== 'counting') return flow;
  const { written, draft, scheduled } = message.cameFrom;
  const rest = put(flow);
  const cancelled = flow.cancelled + 1;
  if (scheduled != null)
    return {
      ...rest,
      cancelled,
      page: { kind: 'message', id },
      messages: withMessage(rest, scheduled),
    };

  return {
    ...rest,
    cancelled,
    page: { kind: 'compose' },
    written,
    draft,
    drafts: draft == null ? rest.drafts : [{ id: draft, written }, ...rest.drafts],
    messages: rest.messages.filter((one) => one.id !== id),
  };
}

/** What a press of Send, Schedule or Save that is refused leaves: where it was pressed, with everything written. */
function refusal(flow: Flow): Flow | null {
  return flow.refusals > 0 ? { ...flow, refusals: flow.refusals - 1, refused: true } : null;
}

function confirm(flow: Flow, at: string, without: readonly Channel[] | null): Flow {
  const channels = flow.written.channels.filter((one) => without?.includes(one) !== true);
  const message = blankMessage(flow);

  return gone(flow, { ...message, sentAt: at, written: { ...flow.written, channels } });
}

function compose(flow: Flow, part: Partial<Flow>): Flow {
  return { ...put(flow), page: { kind: 'compose' }, ...part };
}

export function reduce(flow: Flow, act: Act): Flow {
  switch (act.do) {
    case 'new':
      return compose(flow, { written: FRESH });
    case 'openDraft': {
      if (flow.draft === act.id && flow.page.kind === 'compose') return flow;
      const kept = put(flow);
      const row = kept.drafts.find((one) => one.id === act.id);

      return row == null
        ? kept
        : { ...kept, page: { kind: 'compose' }, written: row.written, draft: row.id };
    }
    case 'close':
    case 'list':
      return flow.scheduled != null && act.do === 'close'
        ? { ...put(flow), page: { kind: 'message', id: flow.scheduled.id } }
        : { ...put(flow), page: { kind: 'list' } };
    case 'waiting':
      return { ...put(flow), page: { kind: 'waiting' } };
    case 'openMessage':
      return { ...put(flow), page: { kind: 'message', id: act.id } };
    case 'write': {
      const written = { ...flow.written, ...act.part };
      const settled =
        flow.problem != null && problemOf({ ...flow, written }) !== flow.problem
          ? null
          : flow.problem;

      return { ...flow, written, problem: settled, refused: false };
    }
    case 'counted':
      return { ...flow, ...act.guests, refused: false };
    case 'sheet':
      return { ...flow, sheet: act.sheet, refused: false };
    case 'preview':
      return { ...flow, previewing: act.on, sheet: null };
    case 'previewAs':
      return { ...flow, previewAs: act.id };
    case 'send': {
      if (!maySend(flow.written)) return flow;
      const problem = problemOf(flow);

      return problem == null
        ? { ...flow, sheet: 'check', problem: null, refused: false }
        : { ...flow, problem, sheet: null, previewing: false };
    }
    case 'edit':
      return flow.page.kind === 'compose'
        ? { ...flow, sheet: null, previewing: false, refused: false }
        : { ...flow, sheet: null, refused: false, written: FRESH, scheduled: null };
    case 'keep': {
      if (flow.scheduled == null || !maySend(flow.written)) return flow;
      const problem = problemOf(flow);
      if (problem != null) return { ...flow, problem, sheet: null, previewing: false };
      const { written, scheduled } = flow;
      const refused = refusal(flow);

      return refused == null
        ? gone(flow, { ...scheduled, written })
        : { ...refused, sheet: null, previewing: false };
    }
    case 'move': {
      if (flow.scheduled == null) return flow;
      const scheduled = { ...flow.scheduled, goesAt: act.goesAt };

      return (
        refusal(flow) ?? {
          ...flow,
          scheduled,
          sheet: null,
          refused: false,
          messages: withMessage(flow, scheduled),
        }
      );
    }
    case 'confirm':
      return refusal(flow) ?? confirm(flow, act.at, act.without);
    case 'schedule':
      return (
        refusal(flow) ??
        gone(flow, { ...blankMessage(flow), state: 'scheduled', left: 0, goesAt: act.goesAt })
      );
    case 'tick':
      return tick(flow);
    case 'cancel':
      return cancel(flow, act.id);
    case 'drop':
      return {
        ...flow,
        page: { kind: 'list' },
        sheet: null,
        messages: flow.messages.filter((one) => one.id !== act.id),
      };
    case 'change':
    case 'sendNow': {
      const message = flow.messages.find((one) => one.id === act.id);
      if (message?.state !== 'scheduled') return flow;
      const { written } = message;

      return act.do === 'change'
        ? compose(flow, { written, scheduled: message })
        : { ...put(flow), written, scheduled: message, sheet: 'check' };
    }
    case 'save':
      return {
        ...flow,
        saved: [...flow.saved, { id: act.id, name: act.name, conditions: act.conditions }],
        made: flow.made + 1,
      };
    case 'rename':
      return {
        ...flow,
        saved: flow.saved.map((one) => (one.id === act.id ? { ...one, name: act.name } : one)),
      };
    case 'forget':
      return forgotten(flow, act.id);
    case 'heard': {
      const message = flow.messages.find((one) => one.id === act.id);
      if (message == null || message.outcome === act.outcome) return flow;
      const { outcome, reached, onItsWay, credits } = act;

      return {
        ...flow,
        balance: credits,
        messages: withMessage(flow, {
          ...message,
          outcome,
          reached,
          onItsWay,
          waits: waitsIn(flow, outcome),
        }),
      };
    }
  }
}

/** The notices of a message that wait for credits, also those of a resend. */
function waitsIn({ added }: Flow, { missed = {}, again = [] }: Outcome): Notice[] {
  return added.flatMap((person) =>
    (['whatsapp', 'sms'] as const)
      .filter(
        (channel) =>
          missed[person.id]?.[channel]?.state === 'queued' ||
          again.some((one) => one.held && one.guest === person.id && one.channel === channel),
      )
      .map((channel) => ({ person, channel })),
  );
}

/** A message to a saved audience keeps the audience's conditions when the audience is deleted. */
function forgotten(flow: Flow, id: string): Flow {
  const conditions: readonly Condition[] =
    flow.saved
      .find((one) => one.id === id)
      ?.conditions.map((one) =>
        one.type === 'inGroup' ? { type: one.type, groupId: one.groupId } : one,
      ) ?? [];
  const without = (written: Written): Written =>
    sameTo(written.to, { kind: 'saved', id })
      ? { ...written, to: { kind: 'filter', conditions } }
      : written;

  const freed = (message: Message): Message => {
    const { written, draft, scheduled } = message.cameFrom;

    return {
      ...message,
      written: without(message.written),
      cameFrom: {
        written: without(written),
        draft,
        scheduled: scheduled && freed(scheduled),
      },
    };
  };

  return {
    ...flow,
    saved: flow.saved.filter((one) => one.id !== id),
    written: without(flow.written),
    drafts: flow.drafts.map((one) => ({ ...one, written: without(one.written) })),
    messages: flow.messages.map(freed),
  };
}
