import { ApiError } from '@soirely/api-client';
import type {
  CreditsWarning,
  DeliveryState,
  GuestMessageChannel,
  GuestMessageDelivery,
  GuestMessageSummary,
  NotSentReason,
} from '@soirely/api-client';
import { wallDay } from './calendar.ts';
import { clockText, eventFormat, formatWallDay } from './datetime.ts';
import { wallDayNumber } from './dayTiles.ts';
import type { Translate } from './eventWords.ts';
import { countryName } from './regions.ts';
import { visibleLength } from './visibleText.ts';

/** A host's message to guests (sc-3942): the same limits and the same closed events on the web, in the app and in the API. */
export const SUBJECT_MAXIMUM = 150;
export const MESSAGE_MAXIMUM = 10_000;
export const GUEST_PAGE_MESSAGE_MAXIMUM = 1000;
const AFTER_END_DAYS = 30;

const AUTOMATIC_MESSAGE_ROW_ORDER = {
  reminders: 0,
  beforeYouCome: 1,
} satisfies Record<CreditsWarning['message'], number>;

export function compareCreditsWarnings(a: CreditsWarning, b: CreditsWarning): number {
  const bySendTime = Date.parse(a.sendsAt) - Date.parse(b.sendsAt);

  return (
    bySendTime || AUTOMATIC_MESSAGE_ROW_ORDER[a.message] - AUTOMATIC_MESSAGE_ROW_ORDER[b.message]
  );
}

export type Closed = 'closedDraft' | 'closedEnded';

export function followUpRecipientCount(
  message: { followUpRecipients?: number | null; noRecipientsLeft?: boolean },
  people: number,
): number {
  return message.followUpRecipients ?? (message.noRecipientsLeft ? 0 : people);
}

export type FollowUpRefusal = { body: string; words: string; readAfter: number };

export function clearRestoredFollowUp(
  refusals: ReadonlyMap<string, FollowUpRefusal>,
  message: { id: string; followUpRecipients?: number | null },
  read: number,
): ReadonlyMap<string, FollowUpRefusal> {
  const refusal = refusals.get(message.id);
  if (refusal == null || read <= refusal.readAfter || (message.followUpRecipients ?? 0) <= 0)
    return refusals;

  const remaining = new Map(refusals);
  remaining.delete(message.id);
  return remaining;
}

/** Why nothing can be sent on this event: a Draft, or more than 30 days after it finished; a paused one can, so the host can say why. */
export function closedOf(
  event: { phase: string; concludedAt: string | null; endsAt: string },
  now: Date,
): Closed | null {
  if (event.phase === 'draft') return 'closedDraft';
  if (event.phase !== 'finished') return null;

  const until = new Date(Date.parse(event.concludedAt ?? event.endsAt));

  until.setUTCDate(until.getUTCDate() + AFTER_END_DAYS);

  return now >= until ? 'closedEnded' : null;
}

/** Over a limit, counted in code points with the ends trimmed, as the API counts; text past a limit stays in the field. */
export function overLimits(
  subject: string,
  message: string,
): { subject?: 'subjectTooLong'; message?: 'messageTooLong' } {
  const over: { subject?: 'subjectTooLong'; message?: 'messageTooLong' } = {};

  if (visibleLength(subject.trim()) > SUBJECT_MAXIMUM) over.subject = 'subjectTooLong';
  if (visibleLength(message.trim()) > MESSAGE_MAXIMUM) over.message = 'messageTooLong';

  return over;
}

/** A message with no Subject is named by its first line, shortened to fit at a word. */
export function shortTitle(title: string, most = 40): string {
  if (title.length <= most) return title;

  const cut = title.slice(0, most + 1);
  const end = cut.lastIndexOf(' ');

  return `${(end > 0 ? cut.slice(0, end) : cut).replace(/[\s.,;:!?]+$/u, '')}…`;
}

/** A delivery's words (sc-3942), as keys under `eventMessages` that each client reads with its own `t`. */
export const DELIVERY_STATE_KEY = {
  queued: 'stateQueued',
  sent: 'stateSent',
  delivered: 'stateDelivered',
  read: 'stateRead',
  reported_as_spam: 'stateReportedAsSpam',
  bounced: 'stateBounced',
  not_sent: 'stateNotSent',
} as const satisfies Record<DeliveryState, string>;

export function notSentKey(reason: NotSentReason | null) {
  switch (reason) {
    case 'no_address':
      return 'noEmail';
    case 'bouncing':
      return 'addressBouncing';
    case 'complained':
      return 'complained';
    case 'unsubscribed':
      return 'unsubscribed';
    case 'provider_blocked':
      return 'cannotEmailAddress';
    case 'too_late':
      return 'notSentTooLate';
    case 'whatsapp_notice_unavailable':
      return 'whatsAppNoticeUnavailable';
    case 'no_whatsapp_consent':
      return 'hasNotAgreedWhatsApp';
    case 'us_number':
      return 'hasUsNumber';
    case 'no_country_price':
      return 'smsNoCountryPrice';
    case 'sms_destination_unavailable':
      return 'smsDestinationUnavailable';
    case 'no_reason_given':
      return 'smsNoReasonGiven';
    default:
      return 'couldNotSendEmail';
  }
}

/** A text's or a WhatsApp message's missing number and stopped messages have their own words, where an email's would be wrong. */
export function notSentOnKey(channel: GuestMessageChannel, reason: NotSentReason | null) {
  if (channel !== 'email' && reason === 'no_address') return 'noPhone';
  if (channel === 'sms' && reason === 'opted_out') return 'smsStoppedTexts';
  if (channel === 'whatsapp' && reason === 'opted_out') return 'stoppedWhatsApp';

  return notSentKey(reason);
}

type DeliveryReason = {
  channel: GuestMessageChannel;
  reason: NotSentReason | null;
  country?: string | null;
  code?: string | null;
};

export function deliveryNotSentWords(delivery: DeliveryReason, locale: string, t: Translate) {
  if (delivery.reason === 'sms_destination_unavailable') {
    const { key, country, code } = smsDestinationLine(
      delivery.country,
      delivery.code ?? null,
      locale,
    );
    return t(`eventMessages.${key}`, {
      ...(country == null ? {} : { country }),
      ...(code == null ? {} : { code }),
    });
  }

  return t(`eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`);
}

export function smsDestinationGuests(
  check: {
    cantBeToldByTexts: readonly {
      guestId: string;
      name: string;
      reason: string;
      country?: string | null;
    }[];
    cantBeTold: readonly { guestId: string }[];
  },
  skipUntold: boolean,
) {
  const untold = new Set(skipUntold ? check.cantBeTold.map((guest) => guest.guestId) : []);

  return check.cantBeToldByTexts.filter(
    (guest) => guest.reason === 'sms_destination_unavailable' && !untold.has(guest.guestId),
  );
}

export function smsReachCounts(check: { cantBeToldByTexts: readonly { reason: string }[] }) {
  return {
    noMobile: check.cantBeToldByTexts.filter((one) => one.reason === 'no_address').length,
    stopped: check.cantBeToldByTexts.filter((one) => one.reason === 'opted_out').length,
    closed: check.cantBeToldByTexts.filter((one) => one.reason === 'sms_destination_unavailable')
      .length,
  };
}

export function untoldLines(
  one: {
    reasons: readonly {
      channel: GuestMessageChannel;
      reason: NotSentReason | null;
      country?: string | null;
    }[];
    smsOff: boolean;
  },
  locale: string,
) {
  const ordinary = untoldKeys({
    ...one,
    reasons: one.reasons.filter((why) => why.reason !== 'sms_destination_unavailable'),
  }).map((key) => ({ key, country: null }));
  const destinations = one.reasons
    .filter((why) => why.reason === 'sms_destination_unavailable')
    .map((why) => smsDestinationLine(why.country, null, locale));

  return [...ordinary, ...destinations];
}

/** Why no ticked channel reaches a guest, each reason once: "No email address · No phone number", ending "SMS is off" when an unticked text would have reached them. */
export function untoldKeys(one: {
  reasons: readonly { channel: GuestMessageChannel; reason: NotSentReason | null }[];
  smsOff: boolean;
}) {
  const keys = one.reasons.map((why) => notSentOnKey(why.channel, why.reason));

  return [...new Set([...keys, ...(one.smsOff ? ['smsIsOff' as const] : [])])];
}

export function emailFailed(delivery: {
  channel: GuestMessageChannel;
  state: DeliveryState;
  reason: NotSentReason | null;
}): boolean {
  return (
    delivery.channel === 'email' &&
    delivery.state === 'not_sent' &&
    (delivery.reason === 'failed' || delivery.reason === 'provider_blocked')
  );
}

/** On a text, Not sent is only Soirely's choice not to send: stopped texts, no number, too late, or stopped after 24 hours. Any other unsent text was tried and failed, and reads Failed (sc-3946, sc-105367). */
export function smsFailed(delivery: {
  channel: GuestMessageChannel;
  state: DeliveryState;
  reason: NotSentReason | null;
}): boolean {
  if (delivery.channel !== 'sms') return false;
  if (delivery.state === 'bounced') return true;

  return (
    delivery.state === 'not_sent' &&
    delivery.reason !== 'sms_destination_unavailable' &&
    delivery.reason !== 'opted_out' &&
    delivery.reason !== 'no_address' &&
    delivery.reason !== 'too_late' &&
    delivery.reason !== 'stopped_after_24h'
  );
}

/** On WhatsApp, Not sent is only Soirely's choice not to send: no consent, a US number while the template is marketing, stopped WhatsApp, no number, too late, or stopped after 24 hours. Any other unsent WhatsApp message was tried and failed, and reads Failed as a bounced one does (sc-129828, sc-132216). */
export function whatsAppFailed(delivery: {
  channel: GuestMessageChannel;
  state: DeliveryState;
  reason: NotSentReason | null;
}): boolean {
  if (delivery.channel !== 'whatsapp') return false;
  if (delivery.state === 'bounced') return true;

  return (
    delivery.state === 'not_sent' &&
    delivery.reason !== 'no_whatsapp_consent' &&
    delivery.reason !== 'us_number' &&
    delivery.reason !== 'opted_out' &&
    delivery.reason !== 'no_address' &&
    delivery.reason !== 'too_late' &&
    delivery.reason !== 'stopped_after_24h'
  );
}

/** Which of the three credit lines a send's credits take, by what it holds: texts, WhatsApp messages, or both (sc-45251). */
export function creditsUseKey(
  check: { toldByTexts: number; textsHeld: number; toldByWhatsApp: number; whatsAppHeld: number },
  channels: readonly GuestMessageChannel[],
): 'textsUse' | 'whatsAppUse' | 'textsAndWhatsAppUse' {
  const sms = channels.includes('sms');
  const whatsApp = channels.includes('whatsapp');
  const texts = sms && (!whatsApp || check.toldByTexts + check.textsHeld > 0);
  const messages = whatsApp && (!sms || check.toldByWhatsApp + check.whatsAppHeld > 0);

  return !messages ? 'textsUse' : !texts ? 'whatsAppUse' : 'textsAndWhatsAppUse';
}

/** A failed or unsent text's reason in sc-3946's words; any reason with none of its own, `failed` and `provider_blocked` among them, is No reason given. */
export function smsFailureKey(reason: NotSentReason | null) {
  switch (reason) {
    case 'number_not_in_use':
      return 'smsNumberNotInUse';
    case 'number_cannot_receive_texts':
      return 'smsNumberCannotReceiveTexts';
    case 'phone_off':
      return 'smsPhoneOff';
    case 'blocked_by_network':
      return 'smsBlockedByNetwork';
    default:
      return null;
  }
}

export function smsDestinationOutcomes(deliveries: readonly GuestMessageDelivery[]) {
  return deliveries.filter((delivery) => delivery.reason === 'sms_destination_unavailable');
}

export function smsDestinationOutcomeId(delivery: GuestMessageDelivery) {
  return `${delivery.guestId}:${delivery.state}:${delivery.country ?? ''}:${delivery.code ?? ''}`;
}

export function smsDestinationRefusal(error: unknown, locale: string) {
  return error instanceof ApiError &&
    error.status === 409 &&
    error.problem.reason === 'sms_destination_unavailable'
    ? smsDestinationLine(error.problem.country, null, locale)
    : null;
}

export function smsDestinationLine(
  country: string | null | undefined,
  code: string | null,
  locale: string,
) {
  if (country == null) {
    return {
      key: code == null ? 'smsDestinationUnavailable' : 'smsDestinationUnavailableCode',
      country: null,
      code,
    } as const;
  }

  return {
    key: code == null ? 'smsCountryUnavailable' : 'smsCountryUnavailableCode',
    country: countryName(country, locale),
    code,
  } as const;
}

/** A failed text's words and the provider's code to fill them with: no code is No reason given, a code with no words of its own is No reason given with the code in brackets (l10n #45569). */
export function smsFailureLine(reason: NotSentReason | null, code: string | null) {
  if (reason === 'no_country_price') return { key: 'smsNoCountryPrice' as const, code: null };
  if (code == null) return { key: 'smsNoReasonGiven' as const, code: null };

  return { key: smsFailureKey(reason) ?? ('smsNoReasonGivenCode' as const), code };
}

/** A bounce's enhanced status code (RFC 3463) in plain words; any other state's code stands alone. */
export function bounceKey(state: DeliveryState, code: string) {
  if (state !== 'bounced') return null;
  if (code.startsWith('5.1.')) return 'doesntExist';

  return code.endsWith('.2.2') ? 'inboxFull' : 'refusedIt';
}

export type SendWithout = 'sendWithoutWhatsApp' | 'sendWithoutSms' | 'sendByEmailOnly';

/** The one Send without past too few credits (sc-114844): the paid channel that waits, or both by email only, never one that would leave nothing to send. Null when nothing waits or no such send is left. */
export function sendWithoutOf(
  check: { textsHeld: number; whatsAppHeld: number },
  channels: readonly GuestMessageChannel[],
): { key: SendWithout; without: GuestMessageChannel[] } | null {
  const whatsApp = channels.includes('whatsapp') && check.whatsAppHeld > 0;
  const sms = channels.includes('sms') && check.textsHeld > 0;

  if (whatsApp && sms)
    return channels.includes('email')
      ? { key: 'sendByEmailOnly', without: ['sms', 'whatsapp'] }
      : null;

  const waits: GuestMessageChannel | null = whatsApp ? 'whatsapp' : sms ? 'sms' : null;

  if (waits == null || !channels.some((channel) => channel !== waits)) return null;

  return {
    key: waits === 'whatsapp' ? 'sendWithoutWhatsApp' : 'sendWithoutSms',
    without: [waits],
  };
}

type Dated = Pick<GuestMessageSummary, 'state' | 'goesAt' | 'wentAt' | 'sentAt'>;

/** The moment a message is filed under in its conversation (sc-124596): the time it is set to go while it has not gone, the time it went once it has. */
export function messageDayAt(message: Dated): string {
  if (message.state === 'sent') return message.wentAt ?? message.sentAt;
  if (message.state === 'countdown') return message.sentAt;

  return message.goesAt ?? message.sentAt;
}

/** Which messages of a conversation, oldest first, open a day of their own in the event's zone and so sit under a day line. */
export function opensDay(messages: readonly Dated[], timeZone: string): boolean[] {
  return opensDayAt(messages.map(messageDayAt), timeZone);
}

export function opensDayAt(moments: readonly string[], timeZone: string): boolean[] {
  const days = moments.map((moment) => wallDay(moment, timeZone));

  return days.map((day, index) => day !== days[index - 1]);
}

/** A day line's words in CLDR's short weekday and date, the year added outside this one; null for today, whose word is the catalogue's. */
export function dayLineWords(
  at: string,
  now: Date,
  locale: string,
  timeZone: string,
): string | null {
  const day = wallDay(at, timeZone);
  const today = wallDay(now, timeZone);

  if (day === today) return null;

  return formatWallDay(day, locale, day.slice(0, 4) !== today.slice(0, 4));
}

/** When a row in Messages went, in the event's zone as its day lines are (sc-125897), short so its tag keeps its line, as the demo has it on the app and the web: the time today, the weekday within a week, else the day and month. */
export function rowWhen(at: string, now: Date, locale: string, timeZone: string): string {
  const days = wallDayNumber(now, timeZone) - wallDayNumber(at, timeZone);
  const shape: Intl.DateTimeFormatOptions =
    days <= 0
      ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
      : days < 7
        ? { weekday: 'short' }
        : { month: 'short', day: 'numeric' };

  const format = eventFormat(locale, { ...shape, timeZone });
  const moment = new Date(at);

  return days <= 0 ? clockText(format, moment) : format.format(moment);
}

export interface MessageConversation<R> {
  id: string;
  first: R;
  newest: R;
  /** Oldest first: the first message, then its follow-ups in the order they were written. */
  messages: R[];
}

/** The API's messages, newest written first, as conversations: a follow-up under the message it continues, the latest conversation first (sc-3942). */
export function conversationsOf<R extends { id: string; follows: string | null }>(
  rows: readonly R[],
): MessageConversation<R>[] {
  const byId = new Map<string, R[]>();

  for (const row of rows) {
    const id = row.follows ?? row.id;
    byId.set(id, [row, ...(byId.get(id) ?? [])]);
  }

  return [...byId].flatMap(([id, messages]) => {
    const first = messages[0];
    const newest = messages.at(-1);

    return first == null || newest == null ? [] : [{ id, first, newest, messages }];
  });
}

export type GuestMessageState =
  'sent' | 'countdown' | 'scheduled' | 'cancelled' | 'too_late' | 'nobody_matched';

/** "Follow-up" starts a conversation's row only while its newest message, a follow-up, is in its ten seconds or still sending; once sent it reads as any row. */
export function followUpBusy(conversation: {
  messages: readonly unknown[];
  newest: { state: GuestMessageState; sending: boolean };
}): boolean {
  return (
    conversation.messages.length > 1 &&
    (conversation.newest.state === 'countdown' || conversation.newest.sending)
  );
}

/** Where a conversation sits in the list, by its newest message whichever session sent it (sc-3963, sc-182578): Scheduled, in its ten seconds or still going out, or Done. */
export function listSection(
  newest: { state: GuestMessageState; sending: boolean } | undefined,
): 'scheduled' | 'sending' | 'done' {
  if (newest == null) return 'done';
  if (newest.state === 'scheduled') return 'scheduled';
  if (newest.state === 'countdown' || newest.sending) return 'sending';

  return 'done';
}

export type ReceiptRowMark = 'sending' | 'sent' | 'delivered' | 'bounced' | 'notsent';

/** A reply receipt's row with its guest (sc-4328): sc-3942's word and shape, and the line under it. Failed takes Bounced's shape and has no line; Bounced has the provider's reason, Not sent the reason Who it reached gives. Keys are under `eventMessages`. */
export function receiptRowOf(receipt: {
  state: DeliveryState;
  reason: NotSentReason | null;
  code: string | null;
}): {
  mark: ReceiptRowMark;
  stateKey: string;
  why: { key: string | null; code: string | null } | null;
} {
  switch (receipt.state) {
    case 'queued':
      return { mark: 'sending', stateKey: DELIVERY_STATE_KEY.queued, why: null };
    case 'sent':
      return { mark: 'sent', stateKey: DELIVERY_STATE_KEY.sent, why: null };
    case 'bounced':
      return {
        mark: 'bounced',
        stateKey: DELIVERY_STATE_KEY.bounced,
        why:
          receipt.code == null
            ? null
            : { key: bounceKey('bounced', receipt.code), code: receipt.code },
      };
    case 'not_sent':
      return receipt.reason == null || receipt.reason === 'failed'
        ? { mark: 'bounced', stateKey: 'receipt.failed', why: null }
        : {
            mark: 'notsent',
            stateKey: DELIVERY_STATE_KEY.not_sent,
            why: { key: notSentKey(receipt.reason), code: null },
          };
    default:
      return { mark: 'delivered', stateKey: DELIVERY_STATE_KEY[receipt.state], why: null };
  }
}

/** When a reply receipt went, or fell due when it was not sent: "Nov 3, 09:36", in the event's zone and on a 24-hour clock (sc-4328). */
export function formatReceiptMoment(at: string, timeZone: string, locale: string): string {
  const moment = new Date(at);
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone });
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });

  return `${day.format(moment)}, ${clockText(time, moment)}`;
}

/** The invitation's email for one guest, read from its plain-text part: the letter's lines up to the three answers, the answers' labels, and the lines after them. */
export function invitationWords(text: string): {
  lines: string[];
  answers: string[];
  after: string[];
  stop: string | null;
} {
  const paragraphs = text.split('\n\n');
  const isAnswer = (one: string) => one.split('\n')[1]?.includes('?answer=') === true;
  const firstAnswer = paragraphs.findIndex(isAnswer);
  const answers = paragraphs.filter(isAnswer).map((one) => one.split('\n')[0] ?? '');
  const lastAnswer = firstAnswer + answers.length;
  const rest = firstAnswer < 0 ? [] : paragraphs.slice(lastAnswer);
  const stop = rest.at(-1)?.split('\n')[0] ?? null;

  return {
    // The event's name and date head the plain-text part; the composer's subject already says them.
    lines: firstAnswer < 0 ? paragraphs.slice(2) : paragraphs.slice(2, firstAnswer),
    answers,
    after: rest.slice(0, -1),
    stop,
  };
}

/** The guest an invitation's card is filled in for, the same on the web and in the app: the first it was sent to, else the first in its audience (`greets`, when the screen that sent it knows it); null when it has neither. */
export function invitationGuest(
  message: {
    guestIds: readonly string[];
    deliveries: readonly { guestId: string; state: DeliveryState }[];
  },
  greets: string | null = null,
): string | null {
  return (
    message.deliveries.find((one) => one.state !== 'not_sent')?.guestId ??
    message.guestIds[0] ??
    greets ??
    message.deliveries[0]?.guestId ??
    null
  );
}
