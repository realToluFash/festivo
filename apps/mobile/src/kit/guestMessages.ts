import {
  type ApiClient,
  ApiError,
  type ChangeKind,
  type DeliveryState,
  type GuestCondition,
  type GuestMessageChannel,
  type GuestMessageCheck,
  type GuestMessageDelivery,
  type GuestMessageDetails,
  type GuestMessageInput,
  type GuestMessageRow,
  type GuestMessageSummary,
  type HeldMessage,
  type NotSentReason,
  type ShownCondition,
} from '@soirely/api-client';
import {
  DELIVERY_STATE_KEY,
  type ReceiptGroup,
  byGuest,
  bounceKey,
  clockText,
  countdownNow,
  dayLineWords,
  emailFailed,
  eventFormat,
  formatEventClock,
  formatEventMoment,
  formatEventShortDay,
  formatWallClock,
  listFormat,
  messageDayAt,
  numberFormat,
  messageSegments,
  neverReached,
  notSentOnKey,
  overLimits,
  receiptGroupOf,
  shortTitle,
  smsDestinationLine,
  smsFailed,
  smsFailureLine,
  tellItemKey,
  changeAudienceWords,
  changeFollowUpChip,
  conditionKey,
  untoldLines,
  type Who,
  wallDay,
  whatsAppFailed,
  withRecipientCount,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { MarkKey } from '../components/MessageMarks.tsx';
import { unsent } from './scheduledMessages.ts';

export function messageDateTime(at: string, timeZone: string, locale: string): string {
  const format = eventFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });

  return clockText(format, new Date(at));
}

export function sentMessageTime(
  message: Pick<GuestMessageSummary, 'state' | 'goesAt' | 'wentAt' | 'sentAt'>,
  now: Date,
  timeZone: string,
  locale: string,
): string {
  return dayLineWords(messageDayAt(message), now, locale, timeZone) === null
    ? formatEventClock(message.sentAt, timeZone, locale)
    : messageDateTime(message.sentAt, timeZone, locale);
}

/** A channel line's time: alone today, with its date on an earlier day ("Dec 13, 12:31"), today being the event's. */
export function reachWhen(at: string, now: Date, timeZone: string, locale: string): string {
  return wallDay(at, timeZone) === wallDay(now, timeZone)
    ? formatEventClock(at, timeZone, locale)
    : messageDateTime(at, timeZone, locale);
}

export function beforeDeliveryWhen(
  at: string,
  now: Date,
  timeZone: string,
  locale: string,
): string {
  return wallDay(at, timeZone) === wallDay(now, timeZone)
    ? formatEventClock(at, timeZone, locale)
    : formatEventShortDay(at, timeZone, locale);
}

export const TO_CHOICES = ['all', 'coming', 'notReplied'] as const;

export type ToChoice = (typeof TO_CHOICES)[number];

export const TO_WORD = {
  all: 'eventMessages.allGuests',
  coming: 'eventMessages.coming',
  notReplied: 'eventMessages.hasntReplied',
} as const;

export const ALL_GUESTS: Who = { kind: 'all' };

/** All guests, or Coming or Hasn't replied as quick picks: the three To offered before saved audiences, counted as the list opens. */
export function quickWho(choice: ToChoice): Who {
  return choice === 'all'
    ? ALL_GUESTS
    : { kind: 'conditions', conditions: [{ type: choice }], pick: choice };
}

/** One of the three, when To is exactly that. */
export function quickOf(who: Who): ToChoice | null {
  if (who.kind === 'all') return 'all';
  if (who.kind !== 'conditions' || who.conditions.length !== 1) return null;
  const only = who.conditions[0]?.type;

  return only === 'coming' || only === 'notReplied' ? only : null;
}

/** The same string for the same people asked for: a count or a reach is kept under it. */
export function whoKey(who: Who): string {
  const quick = quickOf(who);
  if (quick != null) return quick;
  if (who.kind === 'chosen') return `chosen:${[...who.ids].sort().join(',')}`;
  if (who.kind === 'all') return 'all';

  return `who:${who.conditions.map(conditionKey).sort().join('|')}`;
}

export type Unloaded = 'saved' | 'guests';

export function unloadedOf(
  failed: Readonly<Record<Unloaded, boolean>>,
  held: Readonly<Record<Unloaded, unknown>>,
): Unloaded[] {
  return (['saved', 'guests'] as const).filter((list) => failed[list] && held[list] == null);
}

export type Counts = Partial<Record<string, number | null>>;

/** How many To reaches as last counted; chosen guests are counted as they are ticked. */
export function countOf(who: Who, counts: Counts): number | null {
  return who.kind === 'chosen' ? who.ids.length : (counts[whoKey(who)] ?? null);
}

export interface Written {
  to: Who;
  subject: string;
  message: string;
  /** What is ticked under Let them know by, in the order the chips show (sc-126757). */
  channels: readonly GuestMessageChannel[];
}

export const CHANNELS: readonly GuestMessageChannel[] = ['email', 'sms', 'whatsapp'];

export const BLANK: Written = { to: ALL_GUESTS, subject: '', message: '', channels: ['email'] };

export function audienceInput(
  to: Who,
): Pick<GuestMessageInput, 'audience' | 'conditions' | 'guestIds'> {
  if (to.kind === 'all') return { audience: 'all' as const };
  if (to.kind === 'chosen') return { audience: 'chosen' as const, guestIds: [...to.ids] };

  return { audience: 'conditions' as const, conditions: [...to.conditions] };
}

/** A follow-up names the message it follows and no audience of its own: the API sends it to whom that message went (sc-3942). */
export function inputOf(
  { to, subject, message, channels }: Written,
  follows: string | null = null,
): GuestMessageInput {
  return {
    ...(follows != null ? { audience: 'all' as const, follows } : audienceInput(to)),
    subject: subject.trim() === '' ? null : subject,
    message,
    channels: [...channels],
  };
}

/** A chip ticked or unticked, the rest kept, always in the chips' order. */
export function toggled(
  channels: readonly GuestMessageChannel[],
  channel: GuestMessageChannel,
): GuestMessageChannel[] {
  const on = channels.includes(channel);

  return CHANNELS.filter((one) => (one === channel ? !on : channels.includes(one)));
}

export function channelPressHandler(
  channels: readonly GuestMessageChannel[],
  onChange: (next: GuestMessageChannel[]) => void,
) {
  let selected = channels;

  return (channel: GuestMessageChannel) => {
    const next = toggled(selected, channel);
    selected = next;
    onChange(next);
  };
}

/** Whether the check's figures were worked out for what is ticked now; until they are, its Send waits (sc-126757). */
export function countedFor(
  counted: readonly GuestMessageChannel[],
  ticked: readonly GuestMessageChannel[],
): boolean {
  return CHANNELS.every((one) => counted.includes(one) === ticked.includes(one));
}

/** Numbers each ask so only the last one's answer is kept: an answer to an earlier ask, or to one passed over since, is dropped. */
export function latestAsks() {
  let latest = 0;

  return {
    ask: () => ++latest,
    passOver: () => {
      latest += 1;
    },
    keeps: (asked: number) => asked === latest,
  };
}

/** The answer held, while it is for what is asked now: none while nothing is asked or while it answers an earlier ask. */
export function answerFor<T>(got: { key: string; answer: T } | null, key: string | null): T | null {
  return key != null && got?.key === key ? got.answer : null;
}

/** The same key while what would be sent, and when, is the same, so a Send or Schedule repeated after a lost answer is one message; changed words or a changed time are a new one. */
export interface SendKey {
  of: string;
  key: string;
}

export function sendKey(
  was: SendKey | null,
  written: Written,
  mint: () => string,
  at: string | null = null,
  follows: string | null = null,
  without: readonly GuestMessageChannel[] = [],
): SendKey {
  const of = JSON.stringify({ ...inputOf(written, follows), at, without });

  return was?.of === of ? was : { of, key: mint() };
}

export function messageRequest(
  api: Pick<ApiClient, 'sendGuestMessage'>,
  eventId: string,
  input: GuestMessageInput,
  key: string,
) {
  return { input, key, attempt: () => api.sendGuestMessage(eventId, input, key) };
}

export type SendProblem =
  | { kind: 'lost' }
  | { kind: 'nobody' }
  | { kind: 'fields'; subject?: string; message?: string }
  | {
      kind: 'refused';
      line: 'failRole' | 'failDeleted' | 'failRefused' | null;
      said: string | null;
    };

/** How a refused check or Send reads: no answer keeps the words for Try again, the API's 422s go to their field. */
export function sendProblem(error: unknown): SendProblem {
  if (neverReached(error)) return { kind: 'lost' };

  const refused = (line: 'failRole' | 'failDeleted' | 'failRefused') =>
    ({ kind: 'refused', line, said: null }) as const;

  if (!(error instanceof ApiError)) return refused('failRefused');
  if (error.status === 403) return refused('failRole');
  if (error.status === 404) return refused('failDeleted');
  if (error.status === 409) return { kind: 'refused', line: null, said: error.problem.title };
  if (error.status !== 422) return refused('failRefused');

  const codes = (error.problem.violations ?? []).map((one) => one.code);
  const fields = error.fieldErrors();

  if (codes.includes('nobody_matches') || fields.audience != null) return { kind: 'nobody' };
  if (fields.subject == null && fields.message == null) return refused('failRefused');

  return {
    kind: 'fields',
    ...(fields.subject == null ? {} : { subject: fields.subject }),
    ...(fields.message == null ? {} : { message: fields.message }),
  };
}

/** Send to {count} people pressed (sc-134695): Soirely not yet answered while `notSent` is null, then the line saying why it was not sent. */
export interface Going {
  notSent: string | null;
  /** The app cannot tell whether Soirely accepted it (sc-203546): held as while unanswered, until Check status finds out. */
  unsure?: Unsure;
}

export interface Unsure {
  /** Lookups that could not tell. */
  tries: number;
  looking: boolean;
}

export const WAITING: Going = { notSent: null };

/** The check greyed: a press waits on Soirely's answer. */
export function answering(going: Going | undefined): boolean {
  return going?.notSent === null;
}

type FollowUpDraft = {
  written: Written;
  step:
    | { kind: 'write' | 'checking' }
    | { kind: 'check'; channels: readonly GuestMessageChannel[]; going?: Going | undefined };
};

/** False for a second press on a draft already taken: a press can come before the render that greys Send. */
export function takesPress<Draft>(taken: { current: Draft | null }, draft: Draft): boolean {
  if (taken.current === draft) return false;
  taken.current = draft;

  return true;
}

export function confirmCheckedFollowUp<Draft extends FollowUpDraft>(
  draft: Draft | null,
  confirmed: { current: Draft | null },
  send: (written: Written) => void,
): void {
  if (
    draft?.step.kind !== 'check' ||
    answering(draft.step.going) ||
    !countedFor(draft.step.channels, draft.written.channels) ||
    confirmed.current === draft
  )
    return;

  confirmed.current = draft;
  send(draft.written);
}

/** A refusal in its words: the app's own line, or Soirely's when it names a conflict. */
export function refusalWords(
  problem: Extract<SendProblem, { kind: 'refused' }>,
  t: TFunction,
): string {
  return problem.line == null
    ? (problem.said ?? t('eventMessages.failRefused'))
    : t(`eventMessages.${problem.line}`);
}

/** A Send to {count} people that failed (sc-134695): the check stays with its line under its buttons, except where nobody matches or a field is refused, which keep their own answer. */
export type SendFailed =
  { kind: 'notSent'; words: string } | Extract<SendProblem, { kind: 'nobody' | 'fields' }>;

export function sendFailed(problem: SendProblem, t: TFunction): SendFailed {
  if (problem.kind === 'lost') return { kind: 'notSent', words: t('eventMessages.sendOffline') };
  if (problem.kind === 'refused') return { kind: 'notSent', words: refusalWords(problem, t) };

  return problem;
}

export type OverField = 'subject' | 'message';

export function firstOver(written: Written): OverField | null {
  const over = overLimits(written.subject, written.message);

  if (over.subject != null) return 'subject';

  return over.message != null ? 'message' : null;
}

/** A token reads as its word, never as the marks it travels in (sc-3960). */
export function plainWords(t: TFunction, wire: string): string {
  return messageSegments(wire)
    .map((segment) =>
      segment.kind === 'text' ? segment.text : t(`eventMessages.token.${segment.token}`),
    )
    .join('');
}

/** A conversation's name: Invitation for Soirely's invitation, Change · {what} for a change told (sc-4330), else the subject, else the start of the words. */
export function messageTitle(
  t: TFunction,
  message: Pick<GuestMessageSummary, 'subject' | 'firstLine'> &
    Partial<Pick<GuestMessageSummary, 'kind' | 'changes'>>,
): string {
  if (message.kind === 'invitation') return t('eventMessages.invite.title');
  if (message.kind === 'change') return changeTitle(t, message.changes ?? []);

  const subject = plainWords(t, message.subject?.trim() ?? '');

  return subject === '' ? shortTitle(plainWords(t, message.firstLine)) : subject;
}

/** What a row of Waiting for credits is about: the cue a text goes before, the automatic send, or the host's message. */
export function heldTitle(
  t: TFunction,
  one: HeldMessage,
  messages: readonly GuestMessageSummary[],
  automaticName: (name: 'reminders' | 'beforeYouCome') => string,
): string {
  if (one.cue != null) return one.cue;
  if (one.automatic != null)
    return t('eventMessages.held.fromAutomatic', {
      name:
        one.automatic === 'reminders' || one.automatic === 'beforeYouCome'
          ? automaticName(one.automatic)
          : one.automatic,
    });
  const message = messages.find((row) => row.id === one.messageId);

  return message == null ? '' : messageTitle(t, message);
}

export function conversationMessage(
  detail: GuestMessageDetails | null,
  openId: string | null,
  newMessages: readonly GuestMessageDetails[],
  newCountdown?: GuestMessageDetails,
): GuestMessageDetails | null {
  if (openId == null) return null;
  const known = newMessages.find((message) => message.id === openId) ?? null;
  if (detail?.id === openId && (detail.state !== 'countdown' || known?.state !== 'sent'))
    return detail;

  return known ?? (newCountdown?.id === openId ? newCountdown : null);
}

export function messagePeople(message: GuestMessageDetails | null): number {
  return message == null ? 0 : (message.people ?? byGuest(message.deliveries).length);
}

export function followUpsWithConfirmed(
  loaded: readonly GuestMessageDetails[],
  confirmed: readonly GuestMessageDetails[],
): readonly GuestMessageDetails[] {
  if (confirmed.length === 0) return loaded;
  const byId = new Map(loaded.map((one) => [one.id, one]));
  for (const one of confirmed) {
    const previous = byId.get(one.id);
    if (previous?.state !== 'sent') byId.set(one.id, one);
  }

  return [...byId.values()];
}

export function confirmNewMessage(
  newMessages: readonly GuestMessageDetails[],
  found: GuestMessageDetails,
): readonly GuestMessageDetails[] {
  if (found.state !== 'sent' || !newMessages.some((message) => message.id === found.id))
    return newMessages;

  return newMessages.map((message) => (message.id === found.id ? found : message));
}

export function rowsWithNewMessages(
  rows: readonly GuestMessageRow[] | null,
  newMessages: readonly GuestMessageDetails[],
): readonly GuestMessageRow[] {
  if (newMessages.length === 0) return rows ?? [];

  const listed = new Set(rows?.map((row) => row.id));
  const asRow = ({ deliveries, untold, ...message }: GuestMessageDetails): GuestMessageRow => ({
    ...message,
    deliveries: new Set([
      ...deliveries.map((one) => one.guestId),
      ...(untold ?? []).map((one) => one.guestId),
    ]).size,
  });
  const unlisted = newMessages.filter((message) => !listed.has(message.id)).map(asRow);
  const confirmed = new Map(
    newMessages
      .filter((message) => message.follows != null && message.state === 'sent')
      .map((message) => [message.id, asRow(message)]),
  );
  let replaced = false;
  const current = (rows ?? []).map((row) => {
    const replacement = row.state === 'countdown' ? confirmed.get(row.id) : undefined;
    if (replacement == null) return row;
    replaced = true;
    return replacement;
  });

  return unlisted.length > 0 || replaced ? [...unlisted, ...current] : (rows ?? []);
}

export function keepSentNew<Read extends GuestMessageSummary>(
  found: Read,
  previous: Read | undefined,
): Read {
  if (
    previous?.id === found.id &&
    previous.state === 'sent' &&
    !previous.sending &&
    found.version <= previous.version &&
    (found.state === 'countdown' ||
      (found.state === 'sent' && found.sending && found.reached <= previous.reached))
  )
    return previous;

  return found;
}

export function sendingAfterCountdown(message: GuestMessageSummary): boolean {
  return (
    (message.state === 'countdown' && countdownNow(message).sending) ||
    (message.state === 'sent' && message.sending)
  );
}

function changeTitle(t: TFunction, changes: readonly ChangeKind[]): string {
  const [only] = changes;

  return changes.length === 1 && only != null
    ? t('tellGuests.changeOne', { what: t(tellItemKey(only)) })
    : t('tellGuests.changeMany', { count: changes.length });
}

const CONDITION_WORD: Record<Exclude<GuestCondition['type'], 'inGroup'>, string> = {
  replied: 'eventMessages.hasReplied',
  notReplied: 'eventMessages.hasntReplied',
  coming: 'eventMessages.isComing',
  notComing: 'eventMessages.isntComing',
  notSure: 'eventMessages.notSureYet',
  invited: 'eventMessages.invited',
  notInvited: 'eventMessages.notYetInvited',
  hasEmail: 'eventMessages.hasEmail',
  hasMobile: 'eventMessages.hasMobile',
};

function conditionWord(t: TFunction, shown: ShownCondition): string {
  if (shown.type !== 'inGroup') return t(CONDITION_WORD[shown.type]);

  const name = shown.group?.name ?? t('eventMessages.noGroup');

  return t('eventMessages.inGroup', {
    group: shown.group?.deleted === true ? t('eventMessages.deletedGroup', { group: name }) : name,
  });
}

function conditionAudienceWords(t: TFunction, conditions: readonly ShownCondition[]): string {
  const only = conditions.length === 1 ? conditions[0]?.type : undefined;

  return only === 'coming' || only === 'notReplied'
    ? t(TO_WORD[only])
    : `${t('eventMessages.guestsWho')} ${conditions.map((one) => conditionWord(t, one)).join(' · ')}`;
}

export function toWords(
  t: TFunction,
  message: Pick<GuestMessageSummary, 'audience' | 'conditions'> &
    Partial<Pick<GuestMessageSummary, 'kind' | 'changeAudience'>>,
): string {
  if (message.kind === 'change') return changeAudienceWords(message.changeAudience, t);
  if (message.audience === 'all') return t('eventMessages.toAll');
  if (message.audience !== 'conditions') return t('eventMessages.toChosen');

  return t('eventMessages.toAudience', {
    audience: conditionAudienceWords(t, message.conditions ?? []),
  });
}

const CHANNEL_WORD: Record<GuestMessageChannel, string> = {
  email: 'eventMessages.email',
  sms: 'eventMessages.sms',
  whatsapp: 'eventMessages.whatsApp',
};

const HEAD_CHANNEL_WORD: Record<GuestMessageChannel, string> = {
  ...CHANNEL_WORD,
  email: 'eventMessages.headEmail',
};

const ENDED_WORD: Partial<Record<GuestMessageSummary['state'], string>> = {
  scheduled: 'eventMessages.scheduled',
  cancelled: 'eventMessages.cancelledTag',
  too_late: 'eventMessages.notSentTooLate',
};

/** The channels an opened message names, in its header and on Who it reached (sc-203693). */
function toldChannels(
  message: Pick<GuestMessageSummary, 'channels'> & Partial<Pick<GuestMessageDetails, 'toldBy'>>,
): readonly GuestMessageChannel[] {
  return message.toldBy ?? message.channels;
}

/** "To all guests · 96 · on their page · told by Email", the line under an opened message's title; one that never went says only where it stands (sc-117928). */
export function headLine(
  t: TFunction,
  message: Pick<GuestMessageSummary, 'audience' | 'conditions' | 'state' | 'people' | 'channels'> &
    Partial<Pick<GuestMessageDetails, 'kind' | 'reason' | 'changeAudience' | 'toldBy'>>,
  locale: string,
): string {
  const to = toWords(t, message);
  const told = toldChannels(message);
  const ended = ENDED_WORD[message.state];

  if (message.state === 'cancelled' && message.reason === 'messages_stopped')
    return `${to} · ${t('messagesStop.rowStatus')}`;

  if (ended != null) return `${to} · ${t(ended)}`;
  if (message.people == null) return to;

  const page =
    told.length === 0
      ? t('eventMessages.headOnTheirPage', { count: message.people })
      : t('eventMessages.headToldBy', {
          count: message.people,
          channels: listFormat(locale, { type: 'conjunction' }).format(
            told.map((channel) => t(HEAD_CHANNEL_WORD[channel])),
          ),
        });

  if (message.kind === 'change')
    return message.changeAudience?.gone === true
      ? page
      : `${t('eventMessages.guests', { count: message.people })} · ${page}`;

  return `${to} · ${numberFormat(locale).format(message.people)} · ${page}`;
}

export function reachedHeaderLine(
  t: TFunction,
  message: Pick<
    GuestMessageSummary,
    | 'audience'
    | 'conditions'
    | 'kind'
    | 'changeAudience'
    | 'channels'
    | 'state'
    | 'sentAt'
    | 'wentAt'
    | 'goesAt'
  > &
    Partial<Pick<GuestMessageDetails, 'toldBy'>>,
  timeZone: string,
  locale: string,
): string {
  const channels =
    message.channels.length === 0
      ? t('eventMessages.headOnTheirPage')
      : listFormat(locale, { type: 'conjunction' }).format(
          toldChannels(message).map((channel) => t(CHANNEL_WORD[channel])),
        );

  return [toWords(t, message), channels, formatEventMoment(messageDayAt(message), timeZone, locale)]
    .filter(Boolean)
    .join(' · ');
}

/** "To Coming · 96 · Email and SMS", the one line a phone's check shows in place of To and its chips, as the app demo has it (sc-126757). */
export function checkLine(
  t: TFunction,
  to: string,
  channels: readonly GuestMessageChannel[],
  locale: string,
): string {
  return channels.length === 0
    ? to
    : `${to} · ${listFormat(locale, { type: 'conjunction' }).format(
        channels.map((channel) => t(HEAD_CHANNEL_WORD[channel])),
      )}`;
}

/** "To Choose guests · 1 · not sent yet", the line under a message still being written in Messages' list, starting with To as a sent row's does. */
export function draftLine(t: TFunction, chip: string): string {
  return `${t('eventMessages.toAudience', { audience: chip })} · ${t('eventMessages.notSentYet')}`;
}

/** A conversation's row line: who its first message went to, then how far its newest has got. */
export function rowLine(
  t: TFunction,
  row: GuestMessageRow,
  first: Pick<GuestMessageSummary, 'audience' | 'conditions'> &
    Partial<Pick<GuestMessageSummary, 'kind' | 'changeAudience'>> = row,
  locale = 'en',
): string {
  const counts = { count: row.reached, total: row.deliveries };

  return [
    toWords(t, first),
    ...(row.kind === 'change' && row.channels.includes('whatsapp')
      ? [
          listFormat(locale, { type: 'conjunction' }).format(
            row.channels.map((channel) => t(CHANNEL_WORD[channel])),
          ),
        ]
      : []),
    row.noRecipientsLeft
      ? t('eventMessages.noRecipientsLeft')
      : t(row.sending ? 'eventMessages.reachedSoFar' : 'eventMessages.reached', counts),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** How far a message has got, as its opened record says it. */
export function reachWords(
  t: TFunction,
  message: Pick<GuestMessageDetails, 'reached' | 'deliveries' | 'untold' | 'noRecipientsLeft'>,
  sending: boolean,
): string {
  const counts = reachCounts(message);
  if (sending)
    return message.reached === 0
      ? t('eventMessages.sending')
      : `${t('eventMessages.sending')} · ${t('eventMessages.reachedSoFar', counts)}`;

  return message.noRecipientsLeft
    ? t('eventMessages.noRecipientsLeft')
    : t('eventMessages.reached', counts);
}

export function reachCounts(
  message: Pick<GuestMessageDetails, 'reached' | 'deliveries' | 'untold'>,
): { count: number; total: number } {
  return {
    count: message.reached,
    total: byGuest(message.deliveries).length + (message.untold?.length ?? 0),
  };
}

export function missedBy(row: Pick<GuestMessageRow, 'sending' | 'reached' | 'deliveries'>): number {
  return row.sending ? 0 : Math.max(0, row.deliveries - row.reached);
}

export function providerWords(
  t: TFunction,
  state: DeliveryState,
  code: string | null,
): string | null {
  if (code == null) return null;

  const key = bounceKey(state, code);

  return key == null ? `(${code})` : `${t(`eventMessages.${key}`)} (${code})`;
}

/** A failed or unsent text's reason in sc-3946's words, its provider's code after it; a code with no words of its own, or none, is No reason given. */
export function smsFailureWords(
  t: TFunction,
  reason: NotSentReason | null,
  code: string | null,
): string {
  const line = smsFailureLine(reason, code);

  return t(`eventMessages.${line.key}`, { code: line.code });
}

/** A text to a guest with no number was never tried, so it has no state and no time, only the number it lacks beside its channel (sc-105367). */
function noPhone(delivery: GuestMessageDelivery): boolean {
  return (
    delivery.channel === 'sms' && delivery.state === 'not_sent' && delivery.reason === 'no_address'
  );
}

/** 09:00, when a text or WhatsApp message waiting out the guest's night goes. */
export function morningTime(locale: string): string {
  return formatWallClock('09:00', locale);
}

export function waitingWords(t: TFunction, locale: string): string {
  return t('eventMessages.waitingUntil', { time: morningTime(locale) });
}

export function waitsForMorning(delivery: GuestMessageDelivery): boolean {
  return delivery.state === 'queued' && delivery.waitsForMorning === true;
}

function arrived(delivery: GuestMessageDelivery, now: number | undefined): boolean {
  return (
    (delivery.state === 'sent' && !unconfirmed(delivery, now)) ||
    delivery.state === 'delivered' ||
    delivery.state === 'read' ||
    delivery.state === 'reported_as_spam'
  );
}

function unconfirmed(delivery: GuestMessageDelivery, now: number | undefined): boolean {
  return delivery.state === 'sent' && receiptGroupOf(delivery, now) === 'notConfirmed';
}

/** `now` makes a channel Sent a day ago Not confirmed; `locale` writes its 09:00. */
export interface ReadAt {
  now?: number | undefined;
  locale: string;
  showAddress?: boolean;
  /** Who it reached times only a line that arrived; a line that did not carries its reason alone (ux, Settled 15 Dec on sc-3966). */
  arrivedOnly?: boolean;
}

function stateWords(t: TFunction, delivery: GuestMessageDelivery): string {
  if (receiptGroupOf(delivery) === 'stopped') return t('eventMessages.receipt.stopped');
  if (delivery.state === 'queued' && delivery.held === 'credits')
    return t('eventMessages.heldForCredits');
  if (delivery.state === 'not_sent' && delivery.reason === 'too_late')
    return t('eventMessages.notSentTooLate');
  if (delivery.state === 'not_sent' && delivery.reason === 'stopped_after_24h')
    return t('eventMessages.notSentStoppedAfterADay');
  if (emailFailed(delivery) || smsFailed(delivery) || whatsAppFailed(delivery))
    return t('eventMessages.receipt.failed');

  return t(`eventMessages.${DELIVERY_STATE_KEY[delivery.state]}`);
}

/** A WhatsApp message that failed or was never sent has no time after it, as the web's `untimed` has it (sc-129828, qa4's #132160). */
function whatsAppUntimed(delivery: GuestMessageDelivery): boolean {
  return (
    delivery.channel === 'whatsapp' &&
    (delivery.state === 'bounced' || delivery.state === 'not_sent')
  );
}

export const MARKS: Record<DeliveryState, MarkKey> = {
  queued: 'sending',
  sent: 'sent',
  delivered: 'delivered',
  read: 'delivered',
  reported_as_spam: 'delivered',
  bounced: 'bounced',
  not_sent: 'notsent',
};

export const RECEIPT_MARK: Record<ReceiptGroup, MarkKey> = {
  inProgress: 'sending',
  held: 'sending',
  bounced: 'bounced',
  failed: 'bounced',
  notConfirmed: 'unconfirmed',
  tooLate: 'notsent',
  stopped: 'notsent',
  optedOut: 'optout',
  skipped: 'notsent',
  noEmail: 'none',
  cant: 'none',
  cantBeTold: 'none',
  pageOnly: 'none',
  reached: 'delivered',
};

/** An automatic send's line: a text waiting for the morning is the clock, a failed one the bounced cross, a stopped one the optout slash, as the demo draws them. */
export function sentMarkOf(delivery: GuestMessageDelivery): MarkKey {
  if (smsFailed(delivery)) return 'bounced';
  if (waitsForMorning(delivery)) return 'waiting';
  if (delivery.state === 'not_sent' && delivery.reason === 'sms_destination_unavailable')
    return 'notsent';

  return delivery.state === 'not_sent'
    ? RECEIPT_MARK[receiptGroupOf(delivery)]
    : MARKS[delivery.state];
}

/** The mark beside a line follows its words: a failed text is the bounced cross, a stopped one the optout slash, as the demo draws them. */
function markOf(delivery: GuestMessageDelivery, now: number | undefined): MarkKey {
  if (receiptGroupOf(delivery) === 'stopped') return 'notsent';
  if (waitsForMorning(delivery)) return 'waiting';
  if (unconfirmed(delivery, now)) return 'unconfirmed';
  if (delivery.state === 'not_sent' && delivery.reason === 'no_address') return 'none';
  if (emailFailed(delivery) || smsFailed(delivery) || whatsAppFailed(delivery)) return 'bounced';
  if (delivery.state === 'not_sent' && delivery.reason === 'opted_out') return 'optout';

  return MARKS[delivery.state];
}

function whyWords(t: TFunction, delivery: GuestMessageDelivery, locale: string): string | null {
  if (delivery.reason === 'sms_destination_unavailable') {
    const { key, ...values } = smsDestinationLine(delivery.country, delivery.code, locale);

    return t(`eventMessages.${key}`, values);
  }
  if (
    delivery.state === 'not_sent' &&
    (delivery.reason === 'too_late' || delivery.reason === 'stopped_after_24h')
  )
    return null;
  if (whatsAppFailed(delivery)) return null;
  if (delivery.channel !== 'sms') {
    return delivery.state === 'not_sent'
      ? t(`eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`)
      : providerWords(t, delivery.state, delivery.code);
  }
  if (noPhone(delivery)) return t('eventMessages.noPhone');
  if (smsFailed(delivery)) return smsFailureWords(t, delivery.reason, delivery.code);
  if (delivery.state === 'not_sent' && delivery.reason === 'opted_out')
    return t('eventMessages.stoppedTexts');

  return null;
}

function addressWords(t: TFunction, delivery: GuestMessageDelivery): string | null {
  if (!('address' in delivery) || delivery.channel === 'whatsapp') return null;
  if (delivery.address != null) return delivery.address;

  return delivery.channel === 'sms' || delivery.reason === 'no_address'
    ? null
    : t('eventMessages.noEmail');
}

/** Under a person's state: why, when, and their address, which the API gives only with guests.manage; a text waiting for the morning, or a channel not confirmed, says so in place of a time. */
export function deliveryLines(
  t: TFunction,
  delivery: GuestMessageDelivery,
  when: (at: string) => string,
  { now, locale, showAddress = true, arrivedOnly = false }: ReadAt,
): string[] {
  if (receiptGroupOf(delivery) === 'stopped') return [];

  const waits = waitsForMorning(delivery);
  const notConfirmed = unconfirmed(delivery, now);

  return [
    waits
      ? waitingWords(t, locale)
      : notConfirmed
        ? t('eventMessages.deliveryNotConfirmed')
        : whyWords(t, delivery, locale),
    delivery.at == null ||
    (arrivedOnly && !arrived(delivery, now)) ||
    waits ||
    notConfirmed ||
    (delivery.state === 'not_sent' && delivery.reason === 'no_address') ||
    emailFailed(delivery) ||
    whatsAppUntimed(delivery) ||
    delivery.reason === 'stopped_after_24h'
      ? null
      : when(delivery.at),
    showAddress ? addressWords(t, delivery) : null,
  ].filter((line): line is string => line != null && line !== '');
}

export interface ReachLine {
  channel: GuestMessageDelivery['channel'];
  mark: MarkKey;
  /** Queued for want of credits: drawn with the paused mark, as the demo's held line is. */
  held: boolean;
  word: string;
  details: string[];
}

/** A message that went by text names each line's channel. */
export function namesChannels(deliveries: readonly GuestMessageDelivery[]): boolean {
  return deliveries.some((delivery) => delivery.channel === 'sms');
}

/** One guest's lines, a line to each way they were told; a WhatsApp line, and each line once `named`, names its channel, "SMS · Delivered". */
export function reachLinesOf(
  t: TFunction,
  told: readonly GuestMessageDelivery[],
  when: (at: string) => string,
  named: boolean,
  at: ReadAt,
): ReachLine[] {
  return told.map((delivery) => {
    const channel = t(CHANNEL_WORD[delivery.channel]);
    const state = stateWords(t, delivery);
    const held = delivery.state === 'queued' && delivery.held === 'credits';
    const sending =
      delivery.state === 'queued' &&
      !held &&
      !waitsForMorning(delivery) &&
      (named || delivery.channel === 'whatsapp');
    const details = deliveryLines(t, delivery, when, at);

    return {
      channel: delivery.channel,
      mark: markOf(delivery, at.now),
      held,
      word:
        (delivery.state === 'not_sent' && delivery.reason === 'no_address') ||
        waitsForMorning(delivery) ||
        sending
          ? channel
          : named || delivery.channel === 'whatsapp'
            ? `${channel} · ${state}`
            : state,
      details: sending ? [state, ...details] : details,
    };
  });
}

export function cantBeTold(check: GuestMessageCheck, t: TFunction, locale = 'en-GB'): string[] {
  return check.cantBeTold.map((one) =>
    [
      one.name,
      ...untoldLines(one, locale).map(({ key, ...values }) => t(`eventMessages.${key}`, values)),
    ].join(' · '),
  );
}

export type FollowFoot = 'none' | 'readOnly' | 'off' | 'on';

/** What sits at an opened conversation's foot: nothing until its first message has gone, sc-3957's line for a member who only reads, else Write a follow-up, off while the newest message is in its ten seconds. */
export function followFoot(
  first: Pick<GuestMessageSummary, 'state'>,
  newest: Pick<GuestMessageSummary, 'state'>,
  manages: boolean,
): FollowFoot {
  if (unsent(first.state)) return 'none';
  if (!manages) return first.state === 'countdown' ? 'none' : 'readOnly';

  return newest.state === 'countdown' ? 'off' : 'on';
}

export function followAudience(
  t: TFunction,
  first: Pick<GuestMessageSummary, 'audience' | 'conditions'> &
    Partial<Pick<GuestMessageSummary, 'kind' | 'changeAudience'>>,
  people: number,
  locale: string,
): { chip: string; to: string } {
  const counted = (words: string) =>
    people === 0 ? words : withRecipientCount(words, people, locale);
  if (first.kind === 'change') {
    const chip = changeFollowUpChip(first.changeAudience, people, locale, t);
    return { chip, to: t('eventMessages.toAudience', { audience: chip }) };
  }

  if (first.audience === 'conditions') {
    const audience = conditionAudienceWords(t, first.conditions ?? []);
    return {
      chip: counted(audience),
      to: counted(t('eventMessages.toAudience', { audience })),
    };
  }

  const chip = counted(
    t(first.audience === 'all' ? 'eventMessages.allGuests' : 'eventMessages.chooseGuests'),
  );
  return { chip, to: t('eventMessages.toAudience', { audience: chip }) };
}
