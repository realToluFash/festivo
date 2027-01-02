import {
  COUNTDOWN_SECONDS,
  MESSAGE_MAXIMUM,
  SUBJECT_MAXIMUM,
  visibleLength,
} from '@soirely/domain';

import type { Outcome } from '../automaticMessages/automaticRules.ts';
import type { Attempt, Finds, Missed, ScheduleAttempt } from './scheduleAttempt.ts';
import {
  type SendAttempt,
  type SlowAnswer,
  LEFT_AFTER_CHECK,
  SENDING_REACHED,
  SENDING_SECONDS,
  closedUnread,
  isOwed,
} from './sendAttempt.ts';
import { type Talk, type Talks, answeredTalk, arrivedTalk, newest, settledTalk } from './talks.ts';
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
  audienceOf,
  checkOf,
  chosenAlone,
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
  /** Its Schedule or Send has no answer yet, so it cannot be changed or sent (sc-219202, sc-224837). */
  attempt?: Attempt;
  /** What a check found once the message had been left: its check says so as it is opened again. */
  missed?: Missed;
  denied?: true;
}

/** How a scheduled message ended without going. `by` is nobody where Soirely did it. */
export interface Ending {
  why: 'cancelled' | 'nobody' | 'tooLate' | 'finished';
  at: string;
  by?: string;
}

export interface Message {
  id: string;
  state: 'counting' | 'sent' | 'scheduled' | 'ended';
  ended?: Ending;
  written: Written;
  left: number;
  goesAt: string | null;
  sentAt: string | null;
  people: number;
  reached: number;
  onItsWay: boolean;
  sending?: { left: number; reached: number } | undefined;
  told: readonly Channel[];
  waits: readonly Notice[];
  /** Whom it went to and what each was sent, once it has gone. */
  outcome: Outcome | null;
  /** Its place among the messages that have gone, from 1: the list puts the newest first, the queue the oldest. */
  turn: number;
  /** The message it follows, whose page it is on. */
  under?: string;
  settled?: boolean;
  /** What Cancel puts back: the box as it was, its row in the list, or the message as it was scheduled. */
  cameFrom: { written: Written; draft: string | null; scheduled: Message | null };
}

export type Page =
  | { kind: 'list' }
  | { kind: 'waiting'; from?: string | undefined }
  /** `asked`: opened by another page, for one message, and not yet closed. */
  | { kind: 'compose'; asked?: true }
  | { kind: 'message' | 'guest'; id: string };
export type Sheet = 'to' | 'insert' | 'as' | 'check' | 'when' | 'leaving' | 'cancelling';
export type Problem = 'title' | 'message' | 'nobody' | 'choose';

export interface Flow {
  people: readonly Person[];
  added: readonly Person[];
  saved: readonly Saved[];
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
  /** The open message's Schedule or Send, until what became of it is known. */
  attempt: Attempt | null;
  missed: Missed | null;
  /** What the demo answers the next Schedule with, in place of scheduling it. */
  answers: Finds | 'offline' | null;
  /** What the demo answers the next Send with, and when, in place of its ten seconds at once. */
  sendAnswers: SlowAnswer | null;
  denied: boolean;
  drafts: readonly Draft[];
  messages: readonly Message[];
  talks: Talks;
  /** What is written to each guest and not sent. */
  replies: Readonly<Record<string, string>>;
  /** The message a follow-up is open under; `written` is the follow-up then. */
  under: string | null;
  follows: Readonly<Record<string, Written>>;
  /** Counts the Cancels, so that one said twice is still read out twice. */
  cancelled: number;
  made: number;
}

/** The event's guests as they were last read, and whether anything can be sent to them. */
export type Guests = Pick<Flow, 'people' | 'added' | 'refusals'>;

export type Act =
  | { do: 'new' | 'close' | 'list' | 'send' | 'edit' | 'keep' | 'tick' | 'unfollow' | 'arrive' }
  | { do: 'waiting'; from?: string }
  | { do: 'openTalk' | 'follow'; id: string }
  | { do: 'reply'; id: string; words: string }
  | { do: 'answer'; id: string; at: string }
  | { do: 'settle'; id: string; done: boolean; at: string }
  | { do: 'write'; part: Partial<Written> }
  | { do: 'sheet'; sheet: Sheet | null }
  | { do: 'preview'; on: boolean }
  | { do: 'previewAs'; id: string }
  | { do: 'counted'; guests: Guests }
  | { do: 'openDraft' | 'openMessage' | 'cancel' | 'drop' | 'change' | 'sendNow'; id: string }
  | { do: 'confirm'; at: string; without: readonly Channel[] | null }
  | { do: 'schedule' | 'move'; goesAt: string }
  | { do: 'unanswered' | 'checkStatus' | 'checked' | 'answered' }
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
    attempt: null,
    missed: null,
    answers: null,
    sendAnswers: null,
    denied: false,
    drafts: [],
    messages: [],
    talks: [],
    replies: {},
    under: null,
    follows: {},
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

export function writtenTo(flow: Flow, written: Written = flow.written): readonly Person[] {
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
    .filter((one) => one.under == null && (one.state === 'sent' || one.state === 'ended'))
    .sort((one, other) => other.turn - one.turn);
}

/** A message and its follow-ups, oldest first. */
export function threadOf({ messages }: Pick<Flow, 'messages'>, id: string): readonly Message[] {
  return messages
    .filter((one) => one.id === id || one.under === id)
    .sort(
      (one, other) => Number(one.under != null) - Number(other.under != null) || byTurn(one, other),
    );
}

const AHEAD = Number.MAX_SAFE_INTEGER;
const byTurn = (one: Message, other: Message) => (one.turn || AHEAD) - (other.turn || AHEAD);

export function missedBy({ state, people, reached, onItsWay, sending }: Message): number {
  return state === 'sent' && !onItsWay && sending == null ? people - reached : 0;
}

export function needsYou(flow: Pick<Flow, 'messages'>, message: Message): boolean {
  return message.settled !== true && threadOf(flow, message.id).some((one) => missedBy(one) > 0);
}

export type Item =
  { kind: 'talk'; talk: Talk } | { kind: 'message'; message: Message } | { kind: 'invitation' };

export interface Groups {
  needs: readonly Item[];
  done: readonly Item[];
}

const atOf = (flow: Flow, message: Message): string =>
  threadOf(flow, message.id).findLast((one) => one.sentAt != null)?.sentAt ??
  message.ended?.at ??
  '';

/** The list's two groups, each newest first. An invitation is in Done, whoever it missed. */
export function groupsOf(flow: Flow, invitedAt: string | null): Groups {
  const all: { at: string; needs: boolean; item: Item }[] = [
    ...doneMessages(flow).map((message) => ({
      at: atOf(flow, message),
      needs: needsYou(flow, message),
      item: { kind: 'message', message } as const,
    })),
    ...flow.talks.map((talk) => ({
      at: newest(talk)?.at ?? '',
      needs: talk.waiting,
      item: { kind: 'talk', talk } as const,
    })),
    ...(invitedAt == null
      ? []
      : [{ at: invitedAt, needs: false, item: { kind: 'invitation' } as const }]),
  ];
  all.sort((one, other) => Date.parse(other.at) - Date.parse(one.at));
  const of = (needs: boolean) => all.filter((one) => one.needs === needs).map(({ item }) => item);

  return { needs: of(true), done: of(false) };
}

/** What there is to do is at a message's foot: Cancel, for its ten seconds, or the way to the notices that wait. */
export function opensAtEnd({ state, waits }: Message): boolean {
  return state === 'counting' || waits.length > 0;
}

function laidBy(flow: Flow): Flow {
  const { under, written } = flow;
  if (under == null) return flow;
  const { [under]: _, ...follows } = flow.follows;

  return {
    ...flow,
    under: null,
    written: FRESH,
    sheet: null,
    previewing: false,
    problem: null,
    refused: false,
    follows: hasWords(written) ? { ...follows, [under]: written } : follows,
  };
}

function follow(flow: Flow, id: string): Flow {
  const root = flow.messages.find((one) => one.id === id);
  if (root == null || flow.under === id) return flow;
  const { to, channels } = root.written;

  return {
    ...flow,
    page: { kind: 'message', id },
    under: id,
    written: flow.follows[id] ?? { to, channels, title: '', wire: '' },
  };
}

/** The open message goes to the list as one row: its own where it came from one, none where it is blank. */
function put(flow: Flow): Flow {
  if (flow.page.kind !== 'compose') return laidBy(flow);
  const { written, draft, scheduled } = flow;
  const attempt = flow.attempt == null ? {} : { attempt: flow.attempt };
  const shut: Flow = {
    ...flow,
    written: FRESH,
    draft: null,
    scheduled: null,
    sheet: null,
    previewing: false,
    problem: null,
    refused: false,
    attempt: null,
    missed: null,
  };
  if (scheduled != null) return shut;
  if (!hasWords(written)) return { ...shut, drafts: flow.drafts.filter((one) => one.id !== draft) };
  if (draft != null)
    return {
      ...shut,
      drafts: flow.drafts.map((one) =>
        one.id === draft ? { id: draft, written, ...attempt } : one,
      ),
    };

  return {
    ...shut,
    made: flow.made + 1,
    drafts: [{ id: `draft-${flow.made + 1}`, written, ...attempt }, ...flow.drafts],
  };
}

/** The event's messages with the box shut: what was written in it is a draft, however the page is left. */
export function shut(
  flow: Flow,
): Pick<Flow, 'drafts' | 'messages' | 'made' | 'balance' | 'talks' | 'replies' | 'follows'> {
  const { drafts, messages, made, balance, talks, replies, follows } = put(flow);

  return { drafts, messages, made, balance, talks, replies, follows };
}

/** The open message's row: its draft's own, or while its Send is unanswered the one it would leave. */
export function openRow(flow: Flow): string | null {
  return flow.draft ?? (openSend(flow) == null ? null : `draft-${flow.made + 1}`);
}

function openSend({ page, attempt }: Flow): SendAttempt | null {
  return page.kind === 'compose' && attempt?.goesAt === null ? attempt : null;
}

export function listedDrafts(flow: Flow): readonly Draft[] {
  const attempt = openSend(flow);
  const id = openRow(flow);
  if (attempt == null || id == null)
    return flow.drafts.map((one) =>
      one.id === flow.draft ? { id: one.id, written: one.written, ...knownOf(flow) } : one,
    );
  const row: Draft = { id, written: flow.written, attempt };

  return flow.drafts.some((one) => one.id === id)
    ? flow.drafts.map((one) => (one.id === id ? row : one))
    : [row, ...flow.drafts];
}

/** The Send whose answer is still to come, open or back in the list. */
export function sendOwed(flow: Flow): SendAttempt | null {
  const sends = [flow.attempt, ...flow.drafts.map((one) => one.attempt)];

  return sends.find((one): one is SendAttempt => one?.goesAt === null && isOwed(one)) ?? null;
}

function knownOf({ attempt, missed, denied }: Flow): Omit<Draft, 'id' | 'written'> {
  return {
    ...(attempt && { attempt }),
    ...(missed && { missed }),
    ...(denied && { denied: true }),
  };
}

const isLooking = (attempt: Attempt | null | undefined): attempt is ScheduleAttempt =>
  attempt?.goesAt != null && attempt.state === 'looking';

/** The checks under way for a schedule, the first begun first, whether their messages are open or back in the list. */
export function looksOwed(flow: Flow): readonly number[] {
  const kept = flow.drafts.filter((one) => one.id !== flow.draft);

  return [flow, ...kept]
    .flatMap(({ attempt }) => (isLooking(attempt) ? [attempt.look ?? 0] : []))
    .sort((one, other) => one - other);
}

function withMessage(flow: Flow, message: Message): readonly Message[] {
  return flow.messages.some((one) => one.id === message.id)
    ? flow.messages.map((one) => (one.id === message.id ? message : one))
    : [message, ...flow.messages];
}

function gone(flow: Flow, message: Message): Flow {
  const { under } = message;
  const { [under ?? '']: _, ...follows } = flow.follows;
  const rest =
    under == null
      ? flow.messages
      : flow.messages.map((one) => (one.id === under ? { ...one, settled: false } : one));

  return {
    ...flow,
    page: { kind: 'message', id: under ?? message.id },
    under: null,
    follows,
    written: FRESH,
    draft: null,
    scheduled: null,
    sheet: null,
    previewing: false,
    problem: null,
    refused: false,
    attempt: null,
    missed: null,
    drafts: flow.drafts.filter((one) => one.id !== flow.draft),
    messages: withMessage({ ...flow, messages: rest }, message),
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
    ...(flow.under != null && { under: flow.under }),
    cameFrom: { written: flow.written, draft: flow.draft, scheduled: flow.scheduled },
  };
}

function nextTurn(flow: Flow): number {
  return Math.max(0, ...flow.messages.map((one) => one.turn)) + 1;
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
      turn: nextTurn(flow),
    },
  };
}

function onward(message: Message): Message {
  const { sending } = message;
  if (sending == null) return message;
  const { left, reached } = sending;

  return left > 1
    ? { ...message, sending: { left: left - 1, reached } }
    : { ...message, sending: undefined, onItsWay: false, reached };
}

function tick(flow: Flow): Flow {
  let next = flow;
  for (const message of [...flow.messages].reverse()) {
    if (message.sending != null) next = { ...next, messages: withMessage(next, onward(message)) };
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
  if (message.under != null)
    return {
      ...rest,
      cancelled,
      page: { kind: 'message', id: message.under },
      under: message.under,
      written,
      messages: rest.messages.filter((one) => one.id !== id),
    };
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
  return flow.refusals > 0
    ? {
        ...flow,
        refusals: flow.refusals - 1,
        refused: true,
        missed: flow.missed && { ...flow.missed, passed: true },
      }
    : null;
}

function confirm(flow: Flow, at: string, without: readonly Channel[] | null): Flow {
  const channels = flow.written.channels.filter((one) => without?.includes(one) !== true);
  const { sendAnswers, page, scheduled } = flow;
  if (sendAnswers != null && page.kind === 'compose' && scheduled == null)
    return {
      ...flow,
      sendAnswers: null,
      refused: false,
      missed: null,
      attempt: {
        ...sendAnswers,
        state: 'waiting',
        goesAt: null,
        sentAt: at,
        sends: { ...flow.written, channels },
        tries: 0,
      },
    };
  const message = blankMessage(flow);

  return gone(flow, { ...message, sentAt: at, written: { ...flow.written, channels } });
}

function scheduleAt(flow: Flow, goesAt: string): Flow {
  const refused = refusal(flow);
  const missed = { why: 'offline', goesAt } as const;
  if (refused != null) return { ...refused, sheet: 'check', refused: false, missed };
  const { answers } = flow;
  if (answers == null)
    return gone(flow, { ...blankMessage(flow), state: 'scheduled', left: 0, goesAt });
  const answered = { ...flow, answers: null, refused: false };

  return answers === 'offline'
    ? { ...answered, sheet: 'check', missed }
    : {
        ...answered,
        missed: null,
        attempt: { state: 'waiting', goesAt, tries: 0, finds: answers },
      };
}

function settled(flow: Flow, attempt: SendAttempt): Flow {
  const { finds, sends, sentAt, state } = attempt;
  if (finds === 'unread') return { ...flow, attempt: closedUnread(attempt) };
  const record: Message = { ...blankMessage(flow), written: sends, sentAt };
  if (finds === 'open')
    return gone(flow, state === 'looking' ? { ...record, left: LEFT_AFTER_CHECK } : record);
  const went = sent(flow, record);
  const { reached } = went.message;
  const message: Message =
    finds === 'sent'
      ? went.message
      : {
          ...went.message,
          onItsWay: true,
          reached: Math.min(SENDING_REACHED, reached),
          sending: { left: SENDING_SECONDS, reached },
        };

  return { ...gone(flow, message), balance: flow.balance - went.used };
}

function answered(flow: Flow): Flow {
  if (flow.attempt?.goesAt === null && isOwed(flow.attempt)) return settled(flow, flow.attempt);
  for (const { id, written, attempt } of flow.drafts) {
    if (attempt?.goesAt !== null || !isOwed(attempt)) continue;
    const after = settled({ ...flow, written, draft: id, scheduled: null, attempt }, attempt);
    const { messages, made, balance } = after;
    const kept = after.attempt;
    const drafts =
      kept == null
        ? after.drafts
        : after.drafts.map((one) => (one.id === id ? { ...one, attempt: kept } : one));

    return { ...flow, messages, made, balance, drafts };
  }

  return flow;
}

const unsure = (attempt: Attempt): Attempt =>
  attempt.goesAt != null && attempt.state === 'waiting' ? { ...attempt, state: 'unsure' } : attempt;

/** No reply came to a Schedule: its own message says so, whether it is open or back in the list. */
function unanswered(flow: Flow): Flow {
  const { attempt } = flow;
  const scheduling = attempt?.goesAt != null && attempt.state === 'waiting';

  return {
    ...flow,
    attempt: attempt && unsure(attempt),
    sheet: scheduling ? 'check' : flow.sheet,
    drafts: flow.drafts.map((one) =>
      one.attempt == null ? one : { ...one, attempt: unsure(one.attempt) },
    ),
  };
}

const COLLEAGUE = 'Bisi Okafor';
const CANCELLED_AT = '2026-10-24T08:38:00Z';
const FINISHED_AT = '2026-10-24T08:30:00Z';

/** The first check begun has its answer. Away from its message it changes that message's row alone. */
function checked(flow: Flow): Flow {
  const [look] = looksOwed(flow);
  const { attempt } = flow;
  if (look == null) return flow;
  if (isLooking(attempt) && (attempt.look ?? 0) === look) return lookedUp(flow, attempt);
  for (const { id, written, attempt: kept } of flow.drafts) {
    if (id === flow.draft || !isLooking(kept) || (kept.look ?? 0) !== look) continue;
    const opened = { ...flow, written, draft: id, scheduled: null, attempt: kept, missed: null };
    const after = lookedUp(opened, kept);
    const { messages, made, balance } = after;
    const drafts = after.drafts.map((one) =>
      one.id === id ? { id, written, ...knownOf(after) } : one,
    );

    return { ...flow, messages, made, balance, drafts };
  }

  return flow;
}

/** What a check found: the original schedule's own record as it stands now. It never makes another. */
function lookedUp(flow: Flow, attempt: ScheduleAttempt): Flow {
  const { finds, goesAt, tries } = attempt;
  const record: Message = { ...blankMessage(flow), state: 'scheduled', left: 0, goesAt };
  const ended = (ending: Ending): Flow =>
    gone(flow, { ...record, state: 'ended', ended: ending, turn: nextTurn(flow) });

  switch (finds) {
    case 'scheduled':
      return gone(flow, record);
    case 'sent': {
      const went = sent(flow, { ...record, sentAt: goesAt });

      return { ...gone(flow, went.message), balance: flow.balance - went.used };
    }
    case 'cancelled':
      return ended({ why: finds, at: CANCELLED_AT, by: COLLEAGUE });
    case 'finished':
      return ended({ why: finds, at: FINISHED_AT });
    case 'nobody':
    case 'tooLate':
      return ended({ why: finds, at: goesAt });
    case 'nothing':
      return {
        ...flow,
        attempt: { state: 'unsure', goesAt, tries: tries + 1, finds: 'scheduled' },
      };
    case 'refused':
      return { ...flow, attempt: null, missed: { why: 'refused', goesAt } };
    case 'noAccess':
      return {
        ...flow,
        denied: true,
        sheet: null,
        attempt: { state: 'unsure', goesAt, tries, finds },
      };
  }
}

/** All that an open message takes while its Schedule or Send is unanswered: it can be left, and its check opened. */
function mayDo(act: Act): boolean {
  if (act.do === 'sheet') return act.sheet === 'check';

  return !['write', 'send', 'confirm', 'schedule', 'preview'].includes(act.do);
}

function compose(flow: Flow, part: Partial<Flow>): Flow {
  return { ...put(flow), page: { kind: 'compose' }, ...part };
}

export function reduce(flow: Flow, act: Act): Flow {
  if (flow.attempt != null && !mayDo(act)) return flow;
  switch (act.do) {
    case 'new':
      return compose(flow, { written: FRESH });
    case 'openDraft': {
      if (flow.draft === act.id && flow.page.kind === 'compose') return flow;
      const kept = put(flow);
      const row = kept.drafts.find((one) => one.id === act.id);

      return row == null
        ? kept
        : {
            ...kept,
            page: { kind: 'compose' },
            written: row.written,
            draft: row.id,
            attempt: row.attempt ?? null,
            missed: row.missed ?? null,
            denied: row.denied ?? false,
            sheet: row.attempt == null && row.missed == null ? null : 'check',
          };
    }
    case 'close':
    case 'list':
      return flow.scheduled != null && act.do === 'close'
        ? { ...put(flow), page: { kind: 'message', id: flow.scheduled.id } }
        : { ...put(flow), page: { kind: 'list' } };
    case 'waiting':
      return { ...put(flow), page: { kind: 'waiting', from: act.from } };
    case 'openTalk':
      return { ...put(flow), page: { kind: 'guest', id: act.id } };
    case 'follow':
      return follow(flow, act.id);
    case 'unfollow':
      return laidBy(flow);
    case 'reply':
      return { ...flow, replies: { ...flow.replies, [act.id]: act.words } };
    case 'answer': {
      const words = flow.replies[act.id] ?? '';
      if (isBlank(words)) return flow;
      const { [act.id]: _, ...replies } = flow.replies;

      return {
        ...flow,
        replies,
        talks: flow.talks.map((one) =>
          one.id === act.id ? answeredTalk(one, words, act.at) : one,
        ),
      };
    }
    case 'arrive':
      return { ...flow, talks: flow.talks.map(arrivedTalk) };
    case 'settle':
      return {
        ...flow,
        talks: flow.talks.map((one) =>
          one.id === act.id ? settledTalk(one, act.done, act.at) : one,
        ),
        messages: flow.messages.map((one) =>
          one.id === act.id ? { ...one, settled: act.done } : one,
        ),
      };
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
      if (flow.attempt != null) return { ...put(flow), page: { kind: 'list' } };

      return flow.page.kind === 'compose' || flow.under != null
        ? { ...flow, sheet: null, previewing: false, refused: false, missed: null }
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
      return scheduleAt(flow, act.goesAt);
    case 'unanswered':
      return unanswered(flow);
    case 'checkStatus': {
      const { attempt } = flow;
      if (attempt?.state !== 'unsure') return flow;
      if (attempt.goesAt == null) return { ...flow, attempt: { ...attempt, state: 'looking' } };
      const look = flow.made + 1;

      return { ...flow, made: look, attempt: { ...attempt, state: 'looking', look } };
    }
    case 'checked':
      return checked(flow);
    case 'answered':
      return answered(flow);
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
