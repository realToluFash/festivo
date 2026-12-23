import type { DemoLink } from './settings.ts';
import { type Invoice, PLAN_NAMES, type SupportBilling, day, sampleFor } from './supportBilling.ts';
import { AGENT, NOW, OTHER_AGENT, atLine } from './supportCredits.ts';
import {
  type Payment,
  type RefundAsked,
  cash,
  confirmed,
  leftOf,
  lookOf,
  paymentOf,
} from './supportRefund.ts';

export const SUPPORT_CANCELLATION_STATES = [
  'cancelEmpty',
  'cancelSoirely',
  'cancelPaddle',
  'cancelPaddleCharge',
  'cancelPaddleSettled',
  'cancelPending',
  'cancelAwaiting',
  'cancelHandoffFailed',
  'cancelDeclined',
  'cancelKept',
  'cancelCovered',
  'cancelCoveredLess',
  'cancelCoveredNoProof',
  'cancelLater',
  'cancelRepeat',
  'cancelSettled',
  'cancelClose',
  'cancelCloseInvalid',
  'cancelCloseRefused',
  'cancelCloseUnrelated',
  'cancelClosed',
  'cancelClosedMistake',
  'cancelReopenInvalid',
  'cancelReopened',
  'cancelReopenedInTime',
  'cancelReopenedEnded',
  'cancelReopenedDeclined',
  'cancelReopenedRefunded',
  'cancelNew',
  'cancelNewPaddle',
  'cancelInvalid',
  'cancelUnmatched',
  'cancelSaveFailed',
  'cancelNotice',
  'cancelNoticeInvalid',
  'cancelNoticeLater',
  'cancelNoticeCorrect',
  'cancelNoticeCorrected',
  'cancelSectionFailed',
  'cancelNoBilling',
] as const;

export type SupportCancellationState = (typeof SUPPORT_CANCELLATION_STATES)[number];

export function cancellationStateOf(raw: string | null): SupportCancellationState | null {
  return SUPPORT_CANCELLATION_STATES.find((state) => state === raw) ?? null;
}

export const REFUND_DAYS = 14;
const DAY_MS = 86_400_000;

export const ZONES: readonly (readonly [string, string])[] = [
  ['Europe/London', 'London time'],
  ['Europe/Paris', 'Paris time'],
  ['Europe/Madrid', 'Madrid time'],
  ['Africa/Lagos', 'Lagos time'],
  ['UTC', 'UTC'],
];

export type Origin = 'soirely' | 'paddle';

/** A moment as the buyer's message shows it: its date is the effective date, in the buyer's own zone. The time is empty when only the date is verified. */
export interface Sent {
  date: string;
  time: string;
  zone: string;
}

export type Handoff =
  | { kind: 'waiting' }
  | { kind: 'passed'; at: string }
  | { kind: 'failed'; at: string; why: string }
  | { kind: 'direct' };

export interface Acknowledged {
  by: Origin;
  at: string;
  channel: Channel;
  states: string;
}

/** Who added a message to the case, and when. */
export interface Added {
  at: string;
  agent: string;
}

export interface Message {
  origin: Origin;
  sent: Sent | null;
  keptAt: string;
  added?: Added;
}

export interface FollowUp {
  at: string;
  agent: string;
  did: Did;
  keptAt: string;
}

export const CLOSINGS = [
  ['late', 'Refused as late'],
  ['mistake', 'Recorded by mistake'],
] as const;
export type Closing = (typeof CLOSINGS)[number][0];

export interface Closure {
  what: Closing;
  lastDay: string | null;
  legal: string | null;
  reason: string;
  keptAt: string;
  at: string;
  agent: string;
  reopened: { why: string; keptAt: string; at: string; agent: string } | null;
}

export interface Cancellation {
  id: string;
  invoiceId: string;
  origin: Origin;
  sent: Sent | null;
  sentProof: string | null;
  keptAt: string;
  added?: Added;
  received: string;
  handoff: Handoff;
  acknowledged: Acknowledged | null;
  ended: string | null;
  kept: { cents: number; evidence: string } | null;
  proof: { information: string; request: string } | null;
  repeats: readonly Message[];
  followUps: readonly FollowUp[];
  /** The payment's refunds when the case was recorded. They are for something else, so they are never the case's. */
  before: Pick<Payment, 'refunded' | 'open'>;
  /** Newest first. */
  closures: readonly Closure[];
}

export interface Purchase {
  invoiceId: string;
  number: string;
  transaction: string;
  plan: 'solo' | 'agency';
  interval: 'month' | 'year';
  from: string;
  to: string;
  startsAt: string;
  paidAt: string;
  inEea: boolean;
  planChanged: boolean;
}

export const CHANNELS = [
  ['email', 'Email'],
  ['page', 'On Paddle’s page'],
  ['letter', 'Letter'],
] as const;
export type Channel = (typeof CHANNELS)[number][0];

export const DIDS = [
  ['paddle', 'Asked Paddle again'],
  ['legal', 'Told Legal'],
  ['buyer', 'Wrote to the buyer'],
] as const;
export type Did = (typeof DIDS)[number][0];

export function nameIn(pairs: readonly (readonly [string, string])[], key: string): string {
  return pairs.find(([one]) => one === key)?.[1] ?? key;
}

function wallShift(at: number, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(at));
  const of = (type: string) => parts.find((part) => part.type === type)?.value ?? '';

  return (
    Date.parse(`${of('year')}-${of('month')}-${of('day')}T${of('hour')}:${of('minute')}:00Z`) - at
  );
}

export function instantOf(sent: Sent): number {
  const wall = Date.parse(`${sent.date}T${sent.time === '' ? '00:00' : sent.time}:00Z`);
  const near = wall - wallShift(wall, sent.zone);

  return wall - wallShift(near, sent.zone);
}

export function sentWords(sent: Sent | null): string {
  if (sent == null) return 'Not known';

  return sent.time === ''
    ? `${day(sent.date)}, time not known, ${nameIn(ZONES, sent.zone)}`
    : `${day(sent.date)}, ${sent.time} ${nameIn(ZONES, sent.zone)}`;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Never Paddle's end time: the day the buyer sent the first message, or not known. */
export function effectiveOn(one: Cancellation): string | null {
  return one.sent?.date ?? null;
}

export function refundDueOn(one: Cancellation): string | null {
  const effective = effectiveOn(one);

  return effective == null ? null : addDays(effective, REFUND_DAYS);
}

/** Legal's ceiling (#203240): whole 24-hour periods from the start of the paid period to the first message, over the calendar days in it. */
export function mostKept(
  taken: number,
  purchase: Purchase,
  sent: Sent,
): { cents: number; full: number; of: number } {
  const start = Math.max(Date.parse(purchase.startsAt), Date.parse(purchase.paidAt));
  const of = Math.round(
    (Date.parse(`${purchase.to}T00:00:00Z`) - Date.parse(`${purchase.from}T00:00:00Z`)) / DAY_MS,
  );
  const full = Math.min(of, Math.max(0, Math.floor((instantOf(sent) - start) / DAY_MS)));

  return { cents: Math.floor((taken * full) / of), full, of };
}

/** The date from which Legal approved Paddle's written confirmation, or null while it is pending. */
export type Coverage = string | null;

export function isCovered(purchase: Purchase, coverage: Coverage): boolean {
  return coverage != null && purchase.paidAt.slice(0, 10) >= coverage;
}

export function shareAllowed(
  one: Cancellation,
  purchase: Purchase,
  payment: Payment,
  coverage: Coverage,
): { cents: number; words: string } {
  const nothing = (words: string) => ({ cents: 0, words });
  if (!isCovered(purchase, coverage))
    return nothing(
      'The refund is in full: Legal has not recorded Paddle’s written confirmation for this payment.',
    );
  if (one.sent == null)
    return nothing('The refund is in full: the buyer’s sending date is not known.');
  if (purchase.planChanged)
    return nothing(
      'The refund is in full: the plan or billing period changed. Ask Legal about any exception.',
    );
  if (one.proof == null) return nothing('The refund is in full until the proof is on the case.');
  const { cents, full, of } = mostKept(payment.taken, purchase, one.sent);

  return {
    cents,
    words: `${cash(cents, payment.currency)} at most: ${String(full)} full ${full === 1 ? 'day' : 'days'} of ${String(of)}, each 24 hours from the start of the period to the message.`,
  };
}

export function dueBack(
  one: Cancellation,
  purchase: Purchase,
  payment: Payment,
  coverage: Coverage,
): number {
  const allowed = shareAllowed(one, purchase, payment, coverage).cents;

  return payment.taken - Math.min(one.kept?.cents ?? 0, allowed);
}

/** Charges taken after the first message, even the same day. With no sending date, every charge since the purchase. */
export function laterCharges(
  one: Cancellation,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Payment[] {
  const paidAt = (id: string) =>
    Date.parse(purchases.find((purchase) => purchase.invoiceId === id)?.paidAt ?? '');
  const since = one.sent == null ? paidAt(one.invoiceId) : instantOf(one.sent);

  return payments.filter(
    (payment) =>
      payment.invoice.id !== one.invoiceId &&
      (payment.invoice.status === 'paid' || payment.invoice.status === 'refunded') &&
      paidAt(payment.invoice.id) > since,
  );
}

export interface Left {
  key: string;
  words: string;
}

function refundLeft(payment: Payment, owed: number, subject: string): string | null {
  const still = owed - payment.refunded;
  if (still <= 0) return null;
  const amount = cash(still, payment.currency);
  switch (lookOf(payment)) {
    case 'requested':
      return `${subject}: Paddle has not confirmed the refund of ${amount} yet.`;
    case 'awaiting':
      return `${subject}: the refund of ${amount} waits for another agent’s approval.`;
    case 'declined':
      return `${subject}: Paddle declined the refund, and ${amount} is still owed. Take it back to Paddle and tell Legal.`;
    case 'unmade':
      return `${subject}: Paddle holds no refund, and ${amount} is still owed.`;
    case 'partly':
      return `${subject}: Paddle refunded ${cash(payment.refunded, payment.currency)}, and ${amount} is still owed. Take it back to Paddle and tell Legal.`;
    default:
      return `${subject}: ${amount} is owed, and no refund is asked for yet.`;
  }
}

export function outstanding(
  one: Cancellation,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
  coverage: Coverage = null,
): Left[] {
  const left: Left[] = [];
  const add = (key: string, words: string | null) => {
    if (words != null) left.push({ key, words });
  };
  const effective = effectiveOn(one);
  if (one.handoff.kind === 'waiting')
    add('handoff', 'Not passed to Paddle yet. Pass it on the day it arrives.');
  if (one.handoff.kind === 'failed')
    add('handoff', 'The handoff to Paddle failed. Pass it on again.');
  if (one.acknowledged == null) add('acknowledged', 'No acknowledgement to the buyer is recorded.');
  else if (effective != null && one.acknowledged.states !== effective)
    add(
      'acknowledged',
      `The acknowledgement states ${day(one.acknowledged.states)}, not the effective date, ${day(effective)}.`,
    );
  if (one.ended == null) add('ended', 'Paddle has not confirmed that the plan has ended.');
  const bought = payments.find((payment) => payment.invoice.id === one.invoiceId);
  const purchase = purchases.find((each) => each.invoiceId === one.invoiceId);
  if (bought != null && purchase != null)
    add('refund', refundLeft(bought, dueBack(one, purchase, bought, coverage), 'The purchase'));
  for (const charge of laterCharges(one, payments, purchases)) {
    const words = refundLeft(
      charge,
      charge.taken,
      `The later charge of ${day(charge.invoice.issued)}`,
    );
    add(
      `later-${charge.invoice.id}`,
      words != null && effective == null
        ? `${words} If the buyer wrote after it, record when it was sent.`
        : words,
    );
  }

  return left;
}

function sameMessage(one: Message, other: Message): boolean {
  return one.origin === other.origin && one.keptAt === other.keptAt;
}

/** One case for each purchase. A repeat joins it, and the earliest known sending time stays; a repeat never stands in for a first message whose time is not known. */
export function withMessage(one: Cancellation, message: Message): Cancellation {
  const first: Message = { origin: one.origin, sent: one.sent, keptAt: one.keptAt };
  if ([first, ...one.repeats].some((held) => sameMessage(held, message))) return one;
  const earlier =
    first.sent != null && message.sent != null && instantOf(message.sent) < instantOf(first.sent);

  return earlier
    ? { ...one, ...message, repeats: [...one.repeats, first] }
    : { ...one, repeats: [...one.repeats, message] };
}

/** Paddle's webhook, however many times it arrives: the first end time stays. */
export function endedAt(one: Cancellation, at: string): Cancellation {
  return { ...one, ended: one.ended ?? at };
}

export const NOTICES = [
  ['onTime', 'Notice received on time'],
  ['late', 'Notice received late'],
  ['lateUnknown', 'Notice sent late, date received not known'],
  ['missing', 'Notice reported failed or missing'],
  ['laterGiven', 'The buyer was given a later last day'],
  ['laterReported', 'A later last day is reported, not verified'],
] as const;
const NOT_PROVEN = ['notProven', 'Nothing proves the notice arrived'] as const;
const NO_LATER = ['noLater', 'The buyer was given no later last day'] as const;
export type NoticeKind =
  (typeof NOTICES)[number][0] | (typeof NOT_PROVEN)[0] | (typeof NO_LATER)[0];
const NOTICE_NAMES = [...NOTICES, NOT_PROVEN, NO_LATER];

export interface Evidence {
  id: string;
  kind: NoticeKind;
  on: string | null;
  source: string;
  dated: string;
  at: string;
  agent: string;
  corrects?: { id: string; why: string };
}

/** An entry about the notice is never corrected into one about a later day, so a correction cannot drop a day the buyer was given. */
export function correctionsFor(entry: Evidence): readonly (readonly [NoticeKind, string])[] {
  const aboutDay = (kind: NoticeKind) => kind === 'laterGiven' || kind === 'laterReported';
  const same = NOTICES.filter(
    ([kind]) => aboutDay(kind) === (aboutDay(entry.kind) || entry.kind === 'noLater'),
  );

  return [...same, aboutDay(entry.kind) || entry.kind === 'noLater' ? NO_LATER : NOT_PROVEN];
}

export function isSuperseded(entry: Evidence, entries: readonly Evidence[]): boolean {
  return entries.some((one) => one.corrects?.id === entry.id);
}

function standing(entries: readonly Evidence[]): Evidence[] {
  return entries.filter((one) => !isSuperseded(one, entries));
}

export function needsDay(kind: string): kind is 'late' | 'laterGiven' {
  return kind === 'late' || kind === 'laterGiven';
}

function latestDay(entries: readonly Evidence[], kind: NoticeKind): string | null {
  return (
    standing(entries)
      .flatMap((one) => (one.kind === kind && one.on != null ? [one.on] : []))
      .sort()
      .at(-1) ?? null
  );
}

function hasStanding(entries: readonly Evidence[], ...kinds: NoticeKind[]): boolean {
  return standing(entries).some((one) => kinds.includes(one.kind));
}

/** What Billing uses for this transaction. A reported later day holds the route until a correction linked to that report settles it. */
export function readsAs(entries: readonly Evidence[]): string {
  const late = latestDay(entries, 'late');
  const given = latestDay(entries, 'laterGiven');
  const base = hasStanding(entries, 'laterReported')
    ? 'A later last day is reported and not verified, so the buyer’s route stays up'
    : late != null
      ? `Notice received late, on ${day(late)}`
      : hasStanding(entries, 'missing', 'lateUnknown', 'notProven') ||
          !hasStanding(entries, 'onTime')
        ? 'No verified notice, so the longest limit applies'
        : 'Notice received on time';

  return given == null ? base : `${base}. Later last day given to the buyer: ${day(given)}`;
}

/** sc-201662: Legal reviews every EU or EEA refusal, and any other where the notice was not on time. */
export function needsLegal(purchase: Purchase, entries: readonly Evidence[]): boolean {
  return (
    purchase.inEea ||
    !hasStanding(entries, 'onTime') ||
    hasStanding(entries, 'late', 'lateUnknown', 'missing', 'notProven')
  );
}

export function leastLastDay(purchase: Purchase, entries: readonly Evidence[]): string {
  const late = latestDay(entries, 'late');
  const days = [
    addDays(purchase.from, REFUND_DAYS),
    late == null ? null : addDays(late, REFUND_DAYS),
    latestDay(entries, 'laterGiven'),
  ];

  return (
    days
      .flatMap((one) => (one == null ? [] : [one]))
      .sort()
      .at(-1) ?? purchase.from
  );
}

/** What Paddle has done for this case, not for another refund on the same payment. */
export function paddleActed(one: Cancellation, payment: Payment | undefined): string | null {
  if (one.ended != null)
    return `Paddle ended the plan on this request · Paddle, ${atLine(one.ended)}`;
  if (payment == null) return null;
  const heard = payment.heard == null ? 'Paddle' : `Paddle, ${atLine(payment.heard)}`;
  const own = payment.refunded - one.before.refunded;
  if (own > 0) {
    const adjustment = payment.adjustments?.at(-1);

    return [
      `Paddle refunded ${cash(own, payment.currency)} for this case`,
      ...(adjustment == null ? [] : [adjustment]),
      heard,
    ].join(' · ');
  }

  return payment.open?.look === 'declined' && payment.open !== one.before.open
    ? `Paddle declined a refund of ${cash(payment.open.cents, payment.currency)} for this case · ${heard}`
    : null;
}

export function reopenedBecause(
  one: Cancellation,
  purchase: Purchase,
  payment: Payment | undefined,
  entries: readonly Evidence[],
): string | null {
  const [closure] = one.closures;
  if (closure == null) return null;
  if (closure.reopened != null) {
    const { why, keptAt, agent, at } = closure.reopened;

    return `${why} · ${keptAt} · ${agent}, ${atLine(at)}`;
  }
  if (closure.what === 'mistake') return paddleActed(one, payment);
  const sent = effectiveOn(one);
  if (sent == null || closure.lastDay == null) return null;
  const last = [closure.lastDay, leastLastDay(purchase, entries)].sort().at(-1) ?? '';

  if (sent > last) return null;
  const entry = standing(entries).find((each) => each.at >= closure.at);
  const shown =
    one.added != null && one.added.at >= closure.at ? { ...one.added, source: one.keptAt } : entry;

  return [
    `The buyer sent it on ${day(sent)}, and the last day was ${day(last)}`,
    ...(shown == null ? [] : [shown.source, `${shown.agent}, ${atLine(shown.at)}`]),
  ].join(' · ');
}

export function closedAs(
  one: Cancellation,
  purchase: Purchase | undefined,
  payment: Payment | undefined,
  entries: readonly Evidence[],
): Closure | null {
  if (purchase == null || reopenedBecause(one, purchase, payment, entries) != null) return null;

  return one.closures[0] ?? null;
}

export type Form = Readonly<Record<string, string>>;
export type Errors = Readonly<Record<string, string>>;

type Check = (form: Form) => Errors;

const TODAY = NOW.slice(0, 10);

function missing(form: Form, words: Errors): Record<string, string> {
  return Object.fromEntries(
    Object.entries(words).filter(([key]) => (form[key] ?? '').trim() === ''),
  );
}

export function utc(date: string, time: string): string {
  return `${date}T${time}:00Z`;
}

function pastUtc(form: Form, date: string, time: string, errors: Record<string, string>): void {
  if (errors[date] != null || errors[time] != null) return;
  if (Date.parse(utc(form[date] ?? '', form[time] ?? '')) > Date.parse(NOW))
    errors[date] = 'Enter a date and time that has passed.';
}

export function sentFrom(form: Form): Sent | null {
  if (form['known'] === 'no') return null;

  return { date: form['date'] ?? '', time: form['time'] ?? '', zone: form['zone'] ?? '' };
}

const SENT_WORDS = {
  date: 'Enter the date it was sent.',
  time: 'Enter the time it was sent.',
  zone: 'Choose the time zone.',
};

function checkSent(form: Form, needsTime: boolean): Record<string, string> {
  const { time, ...others } = SENT_WORDS;
  const errors = missing(form, needsTime ? { ...others, time } : others);
  if (Object.keys(errors).length > 0) return errors;
  const sent = sentFrom(form);
  if (sent != null && instantOf(sent) > Date.parse(NOW))
    errors['date'] = 'Enter a date and time that has passed.';

  return errors;
}

export const NOT_LISTED = 'not-listed';

export const checkNew: Check = (form) => {
  const errors: Record<string, string> = {
    ...missing(form, {
      origin: 'Choose where the buyer sent it.',
      purchase: 'Choose the purchase.',
    }),
    ...(form['known'] === 'no' && form['origin'] === 'paddle'
      ? {}
      : checkSent(form, form['origin'] !== 'paddle')),
    ...missing(form, {
      gotDate: 'Enter the date.',
      gotTime: 'Enter the time.',
      keptAt: 'Enter where the message is kept.',
    }),
  };
  if (form['purchase'] === NOT_LISTED) errors['purchase'] = CANCELLATION_WORDS.unmatched;
  pastUtc(form, 'gotDate', 'gotTime', errors);
  const sent = sentFrom(form);
  if (
    sent != null &&
    ['date', 'time', 'zone', 'gotDate', 'gotTime'].every((key) => errors[key] == null) &&
    instantOf(sent) > Date.parse(utc(form['gotDate'] ?? '', form['gotTime'] ?? ''))
  )
    errors['gotDate'] = 'Enter a time after the buyer sent it.';

  return errors;
};

export const checkSentForm: Check = (form) => ({
  ...checkSent(form, false),
  ...missing(form, { proof: 'Enter where the evidence is kept.' }),
});

export const checkHandoff: Check = (form) => {
  const errors = missing(form, {
    how: 'Choose what happened.',
    date: 'Enter the date.',
    time: 'Enter the time.',
    ...(form['how'] === 'failed' ? { why: 'Enter what went wrong.' } : {}),
  });
  pastUtc(form, 'date', 'time', errors);

  return errors;
};

export const checkAcknowledged: Check = (form) => {
  const errors = missing(form, {
    by: 'Choose who acknowledged it.',
    date: 'Enter the date.',
    time: 'Enter the time.',
    channel: 'Choose how it was sent.',
    states: 'Enter the cancellation date it states.',
  });
  pastUtc(form, 'date', 'time', errors);

  return errors;
};

const AMOUNT = /^\d+(\.\d{1,2})?$/u;

export function centsIn(raw: string): number {
  return Math.round(Number(raw.trim()) * 100);
}

function checkAmount(raw: string, most: string, atMost: number, why: string): string | null {
  if (raw.trim() === '') return 'Enter the amount.';
  if (!AMOUNT.test(raw.trim())) return 'Enter an amount like 12.50.';
  if (centsIn(raw) === 0) return 'Enter more than 0.';

  return centsIn(raw) > atMost ? `Enter ${most} or less: ${why}` : null;
}

export function checkKept(atMost: number, most: string): Check {
  return (form) => {
    const amount = checkAmount(
      form['amount'] ?? '',
      most,
      atMost,
      'that is what Paddle has not refunded.',
    );

    return {
      ...(amount == null ? {} : { amount }),
      ...missing(form, { evidence: 'Enter where the evidence is kept.' }),
    };
  };
}

export const checkProof: Check = (form) =>
  missing(form, {
    information: 'Enter where the cancellation information is kept.',
    request: 'Enter where the buyer’s request is kept.',
  });

export const checkReopen: Check = (form) =>
  missing(form, {
    why: 'Enter what the evidence shows.',
    keptAt: 'Enter where it is kept.',
  });

function closingBlock(
  what: string,
  one: Cancellation,
  payment: Payment,
  entries: readonly Evidence[],
): string | null {
  const open = lookOf(payment);
  if (open === 'requested' || open === 'awaiting')
    return 'A refund is already asked for. Wait for its outcome first.';
  if (what === 'mistake')
    return paddleActed(one, payment) == null
      ? null
      : 'Paddle has acted on this request, so it was not a mistake. Follow up what is still open instead.';
  if (one.sent == null)
    return 'The sending date is not known, so it cannot be shown to be late. Record when it was sent first.';

  return hasStanding(entries, 'laterReported')
    ? 'A later last day is reported and not verified. Correct that entry in Notice evidence first.'
    : null;
}

export function checkClose(
  one: Cancellation,
  purchase: Purchase,
  payment: Payment,
  entries: readonly Evidence[],
): Check {
  return (form) => {
    const what = form['what'] ?? '';
    const late = what === 'late';
    const errors = missing(form, {
      what: 'Choose why it closes.',
      ...(late ? { lastDay: 'Enter the last day the buyer could cancel.' } : {}),
      ...(late && needsLegal(purchase, entries)
        ? { legal: 'Enter where Legal’s review is kept.' }
        : {}),
      reason: 'Enter the reason.',
      keptAt: 'Enter where the decision is kept.',
    });
    const block = what === '' ? null : closingBlock(what, one, payment, entries);
    if (block != null) errors['what'] = block;
    if (!late || errors['lastDay'] != null) return errors;
    const lastDay = form['lastDay'] ?? '';
    const least = leastLastDay(purchase, entries);
    const sent = effectiveOn(one);
    if (lastDay < least)
      errors['lastDay'] = `Enter ${day(least)} or later: the record gives the buyer until then.`;
    else if (sent != null && sent <= lastDay)
      errors['lastDay'] =
        `The buyer sent it on ${day(sent)}, so it was in time. It cannot be refused as late.`;

    return errors;
  };
}

const ADJUSTMENT = /^adj_[0-9a-z]{26}$/u;

export function checkMatch(payments: readonly Payment[]): Check {
  return (form) => {
    const payment = payments.find((one) => one.invoice.id === form['payment']);
    const errors = missing(form, { payment: 'Choose the payment.' });
    const id = (form['adjustment'] ?? '').trim();
    if (id === '') errors['adjustment'] = 'Enter Paddle’s adjustment ID.';
    else if (!ADJUSTMENT.test(id))
      errors['adjustment'] = 'Enter the whole ID: adj_ and 26 letters and digits.';
    else if (payments.some((one) => one.adjustments?.includes(id)))
      errors['adjustment'] = 'This adjustment is already matched to a payment here.';
    const most = payment == null ? 0 : leftOf(payment);
    const amount =
      payment == null
        ? (form['amount'] ?? '').trim() === ''
          ? 'Enter the amount.'
          : null
        : checkAmount(
            form['amount'] ?? '',
            cash(most, payment.currency),
            most,
            'that is what is left unrefunded.',
          );
    if (amount != null) errors['amount'] = amount;

    return errors;
  };
}

export const checkFollowUp: Check = (form) =>
  missing(form, {
    did: 'Choose what you did.',
    keptAt: 'Enter where it is kept.',
  });

export const checkCorrection: Check = (form) => ({
  ...checkNotice(form),
  ...missing(form, { wrong: 'Enter why the entry is wrong.' }),
});

export const checkNotice: Check = (form) => {
  const kind = form['kind'] ?? '';
  const errors = missing(form, {
    kind: 'Choose what the evidence shows.',
    ...(needsDay(kind)
      ? {
          on:
            kind === 'late'
              ? 'Enter the date the buyer received it.'
              : 'Enter the last day the buyer was given.',
        }
      : {}),
    source: 'Enter who it is from and where it is kept.',
    dated: 'Enter the date of the evidence.',
  });
  if (kind === 'late' && errors['on'] == null && (form['on'] ?? '') > TODAY)
    errors['on'] = 'Enter a date that has passed.';
  if (errors['dated'] == null && (form['dated'] ?? '') > TODAY)
    errors['dated'] = 'Enter a date that has passed.';

  return errors;
};

export function purchaseWords(purchase: Purchase, payment: Payment | undefined): string {
  const paid = payment == null ? '' : ` · ${cash(payment.taken, payment.currency)}`;

  return `${planWords(purchase)} · ${day(purchase.from)}${paid} · ${purchase.number}`;
}

export function planWords(purchase: Purchase): string {
  return `${PLAN_NAMES[purchase.plan]}, ${purchase.interval === 'month' ? 'monthly' : 'yearly'}`;
}

export const ORIGIN_NAMES: Readonly<Record<Origin, string>> = {
  soirely: 'Soirely Support',
  paddle: 'Paddle',
};

export const CANCELLATION_WORDS = {
  title: 'Cancellations',
  none: 'No cancellations recorded.',
  record: 'Record a cancellation…',
  recordTitle: 'Record a cancellation',
  recordGo: 'Record',
  open: 'Open',
  settled: 'Settled',
  stillOpen: 'Still open because',
  settledLine: 'Acknowledged, ended by Paddle, and every refund owed is confirmed.',
  settledUnknown:
    'Acknowledged, ended by Paddle, and every payment refunded in full. The sending date is still not known, and can be added when there is evidence of it.',
  closed: 'Closed without a refund',
  closedLine: (name: string) =>
    `${name}. Closing sent nothing to the buyer and changed no payment.`,
  closures: 'Closed before',
  origin: 'Sent to',
  originHelp: 'Where did the buyer send it?',
  originSoirelyLine: 'Support passes it to Paddle the day it arrives',
  originPaddleLine: 'Paddle already has it',
  purchase: 'Purchase',
  purchaseHelp: 'Solo and Agency payments on this organisation, each its own Paddle transaction.',
  notListed: 'Not listed here',
  unmatched:
    'This purchase is not on this organisation, so nothing is saved here. Find the Paddle transaction ID in the buyer’s message and open the organisation it belongs to.',
  pick: 'Choose one',
  known: 'When it was sent',
  knownYes: 'The date and time are known',
  knownNo: 'Not known yet',
  knownNoLine: 'Add it when Paddle or the buyer shows when',
  sentDate: 'Date sent',
  sentTime: 'Time sent',
  sentTimeHelp: 'Leave it empty if only the date is known. The day then counts from its start.',
  zone: 'Time zone',
  sentHelp: 'As the buyer’s message shows it. The date sent is the effective date.',
  gotDate: (origin: string) =>
    origin === 'paddle' ? 'Date Paddle told Soirely' : 'Date Soirely received it',
  gotTime: 'Time, in UTC',
  keptAt: 'Where the message is kept',
  keptHelp: 'A ticket or email reference. Never paste the message or a guest’s details.',
  saveFailed:
    'Soirely did not answer, so this may not be saved. Press Record again: the same message is never recorded twice.',
  recorded: 'Cancellation recorded. It stays open until it is acknowledged, ended and refunded.',
  added: (sent: string) =>
    `Added to the cancellation already recorded for this purchase. The first sending time is ${sent}.`,
  already: 'This message is already on the case, so nothing changed.',
  firstSent: 'First sent',
  effective: 'Effective date',
  effectiveUnknown: 'Not known until the sending date is',
  noneClosed: 'None, closed without a refund',
  sentShown: 'Shown by',
  due: 'Refund due',
  dueLine: 'Approval and Paddle’s review do not move it',
  overdue: 'Overdue',
  subscription: 'Paddle subscription',
  transaction: 'Paddle transaction',
  message: 'Message kept at',
  notice: 'Notice evidence',
  got: { soirely: 'Received by Soirely', paddle: 'Told by Paddle' },
  handoff: 'Passed to Paddle',
  handoffDirect: 'Not needed, Paddle has it',
  handoffWaiting: 'Not yet',
  handoffFailed: 'Failed',
  acknowledged: 'Acknowledged to the buyer',
  acknowledgedNot: 'Not recorded',
  acknowledgedHelp:
    'An acknowledgement says the cancellation arrived. It does not say the plan has ended or money is back.',
  ended: 'Plan ended at Paddle',
  endedNot: 'Not confirmed',
  refund: 'Refund',
  keptBack: 'Kept by Paddle',
  keptNone: 'Nothing recorded',
  unrelated: (amount: string) =>
    `${amount} was refunded before this case was recorded, so it is not for this request.`,
  later: 'Charges after the message',
  laterUnknown: 'Charges after the purchase',
  laterNone: 'None',
  repeats: 'Repeat messages',
  followUps: 'Follow-ups',
  adjustment: 'Paddle adjustment',
  sentAct: 'Record when it was sent…',
  sentTitle: 'Record when it was sent',
  proof: 'Where the evidence is kept',
  proofHelp: 'Paddle’s answer or the buyer’s message, by reference. Never Paddle’s own end time.',
  handoffAct: 'Record the handoff…',
  handoffTitle: 'Record the handoff to Paddle',
  handoffHow: 'What happened',
  handoffPassed: 'Paddle has it',
  handoffPassedLine: 'Passed on, and Paddle took it',
  handoffNo: 'It did not go through',
  handoffNoLine: 'The case stays open',
  why: 'What went wrong',
  acknowledgedAct: 'Record the acknowledgement…',
  acknowledgedTitle: 'Record the acknowledgement',
  by: 'Who sent it',
  channel: 'How it was sent',
  states: 'Cancellation date it states',
  keptAct: 'Record an amount kept…',
  keptTitle: 'Record an amount kept',
  keptAmount: 'Amount kept',
  keptAmountHelp: 'What Paddle shows it kept of this payment. It does not change what is owed.',
  keptEvidence: 'Where Paddle’s record of this transaction is kept',
  proofAct: 'Record the proof for a share…',
  proofTitle: 'Record the proof for a share',
  proofLine: 'Both must date from before the service began. Without either, the refund is in full.',
  proofInformation: 'Where the cancellation information the buyer got is kept',
  proofRequest: 'Where the buyer’s request to start at once is kept',
  proofOn: 'Proof on the case',
  closeAct: 'Close without a refund…',
  closeTitle: 'Close without a refund',
  closeGo: 'Close case',
  closeWhat: 'Why it closes',
  closeLateLine: 'The buyer wrote after their last day to cancel',
  closeMistakeLine: 'Nobody asked for this cancellation, or it belongs to another purchase',
  closeLastDay: 'Last day the buyer could cancel',
  closeLastDayHelp: 'The latest of the legal deadline and any later day the buyer was given.',
  closeLegal: 'Where Legal’s review is kept',
  closeLegalHelp: 'Needed here: an EU or EEA purchase, or no proof the notice came on time.',
  closeReason: 'Reason',
  closeKept: 'Where the decision is kept',
  closeLine:
    'This sends nothing to the buyer, and changes no plan or payment. The case and its evidence stay here.',
  reopenAct: 'Reopen on new evidence…',
  reopenTitle: 'Reopen on new evidence',
  reopenGo: 'Reopen',
  reopenWhy: 'What the evidence shows',
  matchAct: 'Match a Paddle refund…',
  matchTitle: 'Match a Paddle refund',
  matchLine: 'For a refund Paddle made itself. This asks Paddle for nothing.',
  payment: 'Payment',
  adjustmentHelp: 'On the refund in Paddle’s dashboard.',
  amount: 'Amount refunded',
  followAct: 'Record a follow-up…',
  followTitle: 'Record a follow-up',
  did: 'What you did',
  followKept: 'Where it is kept',
  save: 'Save',
  payments: 'Go to Payments and invoices',
  noticeAct: 'Notice evidence…',
  noticeName: (number: string) => `Notice evidence for invoice ${number}…`,
  noticeTitle: (number: string) => `Notice evidence for invoice ${number}`,
  noticeKind: 'What it shows',
  noticeReceived: 'Date the buyer received it',
  noticeLater: 'Last day the buyer was given',
  noticeLaterHelp:
    'Enter it the same day it is given. An earlier date never shortens the buyer’s window.',
  noticeSource: 'Who it is from, and where it is kept',
  noticeDated: 'Date of the evidence',
  noticeSaved: (number: string) => `Notice evidence saved for invoice ${number}.`,
  noticeReads: 'Billing reads',
  correctAct: 'Correct…',
  correctName: (entry: string) => `Correct… ${entry}`,
  correctTitle: 'Correct notice evidence',
  correcting: 'The entry this replaces',
  correctingLine: 'It stays in the history, marked Superseded.',
  correctingDay:
    'A day the buyer was given still counts, even if giving it was a mistake. Correct this only if the entry itself is wrong.',
  wrong: 'Why the entry is wrong',
  corrected: (number: string) => `Correction saved for invoice ${number}.`,
  superseded: 'Superseded',
  auditStandIn: 'Stand-in, in the demo only: the line this adds to the organisation’s Audit log.',
  endStandIn: 'Stand-in, in the demo only: Paddle’s webhook for the end of this plan.',
  endGo: 'Paddle ends the plan',
};

export function handoffWords(handoff: Handoff): string {
  switch (handoff.kind) {
    case 'direct':
      return CANCELLATION_WORDS.handoffDirect;
    case 'waiting':
      return CANCELLATION_WORDS.handoffWaiting;
    case 'passed':
      return atLine(handoff.at);
    case 'failed':
      return `${CANCELLATION_WORDS.handoffFailed} · ${atLine(handoff.at)} · ${handoff.why}`;
  }
}

export function acknowledgedWords(one: Acknowledged): string {
  return `${atLine(one.at)} · by ${ORIGIN_NAMES[one.by]} · ${nameIn(CHANNELS, one.channel)} · states ${day(one.states)}`;
}

export function evidenceName(one: Evidence): string {
  const on = one.on == null ? '' : `: ${day(one.on)}`;

  return `${nameIn(NOTICE_NAMES, one.kind)}${on}`;
}

export function correctsWords(one: Evidence, entries: readonly Evidence[]): string | null {
  const wrong = entries.find((each) => each.id === one.corrects?.id);
  if (wrong == null || one.corrects == null) return null;

  return `Corrects “${evidenceName(wrong)}”, entered ${atLine(wrong.at)}: ${one.corrects.why}`;
}

export function closureWords(one: Closure): string {
  return `${nameIn(CLOSINGS, one.what)} · ${closureDetails(one)}`;
}

export function closureDetails(one: Closure): string {
  return [
    one.lastDay == null ? null : `Last day to cancel ${day(one.lastDay)}`,
    one.reason,
    one.keptAt,
    one.legal == null ? null : `Legal’s review: ${one.legal}`,
    `${one.agent}, ${atLine(one.at)}`,
  ]
    .filter((part) => part != null)
    .join(' · ');
}

export function evidenceWords(one: Evidence): string {
  return `${evidenceName(one)} · ${one.source}, dated ${day(one.dated)} · entered by ${one.agent}, ${atLine(one.at)}`;
}

export function caseAudit(what: string, number: string): string {
  return `${what} on the cancellation of invoice ${number} · Soirely support`;
}

const PURCHASE = 'xp';
const RENEWAL = 'xr';

const SOLO_PURCHASE: Purchase = {
  invoiceId: PURCHASE,
  number: '2026-11-0533',
  transaction: 'txn_01jdt6x4b8n2q5s7v9y1c3f6h8',
  plan: 'solo',
  interval: 'month',
  from: '2026-11-28',
  to: '2026-12-28',
  startsAt: '2026-11-28T10:13:00Z',
  paidAt: '2026-11-28T10:14:00Z',
  inEea: false,
  planChanged: false,
};

const paidInvoice = (purchase: Purchase, total: number): Invoice => ({
  id: purchase.invoiceId,
  number: purchase.number,
  issued: purchase.from,
  total,
  status: 'paid',
});

const BASE: Cancellation = {
  id: 'k1',
  invoiceId: PURCHASE,
  origin: 'soirely',
  sent: { date: '2026-12-10', time: '08:40', zone: 'Europe/London' },
  sentProof: null,
  keptAt: 'Support ticket 4311',
  received: '2026-12-10T08:41:00Z',
  handoff: { kind: 'passed', at: '2026-12-10T09:05:00Z' },
  acknowledged: {
    by: 'paddle',
    at: '2026-12-10T11:20:00Z',
    channel: 'email',
    states: '2026-12-10',
  },
  ended: '2026-12-11T09:02:00Z',
  kept: null,
  proof: null,
  repeats: [],
  followUps: [],
  before: { refunded: 0, open: null },
  closures: [],
};

const FROM_PADDLE: Cancellation = {
  ...BASE,
  origin: 'paddle',
  sent: null,
  keptAt: 'Paddle email, ticket 4309',
  received: '2026-12-09T15:10:00Z',
  handoff: { kind: 'direct' },
  acknowledged: {
    by: 'paddle',
    at: '2026-12-09T14:55:00Z',
    channel: 'email',
    states: '2026-12-09',
  },
  ended: '2026-12-09T14:52:00Z',
};

export interface Sample {
  billing: SupportBilling;
  purchases: readonly Purchase[];
  payments: readonly Payment[];
  asked: readonly RefundAsked[];
  cases: readonly Cancellation[];
  evidence: Readonly<Record<string, readonly Evidence[]>>;
  coverage: Coverage;
}

function soloBilling(purchases: readonly Purchase[], total: number): SupportBilling {
  const free = sampleFor('free', null);
  if (free == null) throw new Error('no Free sample');
  const latest = purchases[0] ?? SOLO_PURCHASE;
  const first = purchases.at(-1) ?? latest;

  return {
    ...free,
    organisation: { id: 'org-tunde', name: 'Tunde Bakare Events' },
    organisations: [{ id: 'org-tunde', name: 'Tunde Bakare Events' }],
    contact: 'accounts@tundebakare.events',
    plan: 'solo',
    currency: 'GBP',
    source: 'paddle',
    interval: latest.interval,
    periodStart: latest.from,
    periodEnd: latest.to,
    lastPeriodStart: addDays(first.from, -30),
    customerRef: 'ctm_01jdt6w9a3d5f7h1k4m6p8r2t5',
    subscriptionRef: 'sub_01jdt6x1c4e6g8j2m5p7r9t3v6',
    history: [
      {
        id: 'x1',
        at: `${first.from}T10:14:00Z`,
        kind: 'plan',
        from: 'free',
        to: 'solo',
        agent: null,
      },
    ],
    invoices: purchases.map((purchase) => paidInvoice(purchase, total)),
  };
}

export function movedToFree(billing: SupportBilling, at: string): SupportBilling {
  if (billing.plan === 'free') return billing;

  return {
    ...billing,
    plan: 'free',
    source: 'manual',
    interval: null,
    periodStart: at.slice(0, 10),
    periodEnd: null,
    history: [
      { id: 'x-end', at, kind: 'plan', from: billing.plan, to: 'free', agent: null },
      ...billing.history,
    ],
  };
}

const LATE_ENTRY: Evidence = {
  id: 'e1',
  kind: 'late',
  on: '2026-11-30',
  source: 'Paddle email, ticket 4288',
  dated: '2026-12-01',
  at: '2026-12-01T09:12:00Z',
  agent: OTHER_AGENT,
};

const LATE_REQUESTS: readonly SupportCancellationState[] = [
  'cancelClose',
  'cancelCloseInvalid',
  'cancelClosed',
  'cancelReopenInvalid',
  'cancelReopened',
  'cancelReopenedInTime',
];

const CLOSED_LATE: Closure = {
  what: 'late',
  lastDay: '2026-11-25',
  legal: null,
  reason: 'Sent 15 days after the last day',
  keptAt: 'Support ticket 4311',
  at: '2026-12-11T09:40:00Z',
  agent: AGENT,
  reopened: null,
};

const CLOSED_MISTAKE: Closure = {
  what: 'mistake',
  lastDay: null,
  legal: null,
  reason: 'The buyer asked how to cancel and did not cancel',
  keptAt: 'Support ticket 4311',
  at: '2026-12-10T09:20:00Z',
  agent: OTHER_AGENT,
  reopened: null,
};

export function cancellationSampleFor(state: SupportCancellationState): Sample {
  const yearly: Purchase = { ...SOLO_PURCHASE, interval: 'year', to: '2027-11-28' };
  const longAgo: Purchase = {
    ...yearly,
    from: '2026-11-11',
    to: '2027-11-11',
    startsAt: '2026-11-11T10:13:00Z',
    paidAt: '2026-11-11T10:14:00Z',
  };
  const renewed: readonly Purchase[] = [
    {
      ...SOLO_PURCHASE,
      invoiceId: RENEWAL,
      number: '2026-12-0207',
      transaction: 'txn_01jev1k3n5q7s9u2w4y6a8c1e3',
      from: '2026-12-10',
      to: '2027-01-10',
      startsAt: '2026-12-10T10:13:00Z',
      paidAt: '2026-12-10T10:14:00Z',
    },
    {
      ...SOLO_PURCHASE,
      number: '2026-11-0302',
      from: '2026-11-10',
      to: '2026-12-10',
      startsAt: '2026-11-10T10:13:00Z',
      paidAt: '2026-11-10T10:14:00Z',
    },
  ];
  const isLate = LATE_REQUESTS.includes(state);
  const purchases =
    state === 'cancelAwaiting'
      ? [yearly]
      : isLate
        ? [longAgo]
        : state === 'cancelLater' || state === 'cancelPaddleCharge'
          ? renewed
          : [SOLO_PURCHASE];
  const total = state === 'cancelAwaiting' || isLate ? 390 : 39;
  const cases = casesFor(state);
  const solo = soloBilling(purchases, total);
  const ended = cases[0]?.ended;
  const billing = ended == null ? solo : movedToFree(solo, ended);

  return {
    billing,
    purchases,
    payments: billing.invoices.map((invoice) =>
      paymentAt(state, paymentOf(invoice, billing.currency)),
    ),
    asked:
      state === 'cancelAwaiting'
        ? [
            {
              id: 'r1',
              invoiceId: PURCHASE,
              number: yearly.number,
              cents: 39_000,
              currency: 'GBP',
              agent: OTHER_AGENT,
              reason: 'Immediate cancellation sent 10 Dec, ticket 4311',
              at: '2026-12-11T09:20:00Z',
            },
          ]
        : [],
    cases,
    evidence: evidenceFor(state),
    coverage: state.startsWith('cancelCovered') ? '2026-11-01' : null,
  };
}

function casesFor(state: SupportCancellationState): readonly Cancellation[] {
  switch (state) {
    case 'cancelSoirely':
      return [{ ...BASE, acknowledged: null, ended: null }];
    case 'cancelPaddle':
      return [{ ...FROM_PADDLE, acknowledged: null }];
    case 'cancelPaddleSettled':
      return [FROM_PADDLE];
    case 'cancelPaddleCharge':
      return [
        {
          ...FROM_PADDLE,
          received: '2026-12-10T15:10:00Z',
          acknowledged: {
            by: 'paddle',
            at: '2026-12-10T14:55:00Z',
            channel: 'email',
            states: '2026-12-10',
          },
          ended: '2026-12-10T14:52:00Z',
        },
      ];
    case 'cancelKept':
    case 'cancelCoveredNoProof':
      return [
        { ...BASE, kept: { cents: 1430, evidence: 'Paddle transaction report, ticket 4327' } },
      ];
    case 'cancelCovered':
    case 'cancelCoveredLess':
      return [
        {
          ...BASE,
          kept: {
            cents: state === 'cancelCovered' ? 1600 : 1000,
            evidence: 'Paddle transaction report, ticket 4327',
          },
          proof: {
            information: 'Paddle order email, ticket 4326',
            request: 'Paddle checkout record, ticket 4326',
          },
        },
      ];
    case 'cancelClose':
    case 'cancelCloseInvalid':
      return [{ ...BASE, acknowledged: null, ended: null }];
    case 'cancelClosed':
    case 'cancelReopenInvalid':
    case 'cancelReopenedInTime':
      return [{ ...BASE, acknowledged: null, ended: null, closures: [CLOSED_LATE] }];
    case 'cancelReopened':
      return [
        {
          ...BASE,
          acknowledged: null,
          ended: null,
          closures: [
            {
              ...CLOSED_LATE,
              reopened: {
                why: 'Paddle’s chat with the buyer gave them until 12 Dec',
                keptAt: 'Paddle email, ticket 4331',
                at: '2026-12-11T10:05:00Z',
                agent: OTHER_AGENT,
              },
            },
          ],
        },
      ];
    case 'cancelCloseUnrelated':
      return [
        {
          ...BASE,
          handoff: { kind: 'waiting' },
          acknowledged: null,
          ended: null,
          before: { refunded: 1000, open: null },
        },
      ];
    case 'cancelClosedMistake':
      return [
        {
          ...BASE,
          handoff: { kind: 'waiting' },
          acknowledged: null,
          ended: null,
          closures: [CLOSED_MISTAKE],
        },
      ];
    case 'cancelReopenedEnded':
      return [{ ...BASE, acknowledged: null, closures: [CLOSED_MISTAKE] }];
    case 'cancelReopenedDeclined':
    case 'cancelReopenedRefunded':
      return [{ ...BASE, acknowledged: null, ended: null, closures: [CLOSED_MISTAKE] }];
    case 'cancelCloseRefused':
    case 'cancelPending':
    case 'cancelAwaiting':
    case 'cancelSettled':
      return [BASE];
    case 'cancelHandoffFailed':
      return [
        {
          ...BASE,
          handoff: {
            kind: 'failed',
            at: '2026-12-10T09:05:00Z',
            why: 'Paddle’s seller support returned it',
          },
          acknowledged: null,
          ended: null,
        },
      ];
    case 'cancelDeclined':
      return [
        {
          ...BASE,
          followUps: [
            {
              at: '2026-12-11T10:15:00Z',
              agent: AGENT,
              did: 'legal',
              keptAt: 'Support ticket 4311',
            },
          ],
        },
      ];
    case 'cancelLater':
      return [
        {
          ...BASE,
          ended: '2026-12-11T09:15:00Z',
        },
      ];
    case 'cancelRepeat':
      return [
        {
          ...BASE,
          repeats: [
            {
              origin: 'soirely',
              sent: { date: '2026-12-11', time: '07:55', zone: 'Europe/London' },
              keptAt: 'Support ticket 4316',
            },
            { origin: 'paddle', sent: null, keptAt: 'Paddle email, ticket 4318' },
          ],
        },
      ];
    default:
      return [];
  }
}

function paymentAt(state: SupportCancellationState, payment: Payment): Payment {
  if (payment.invoice.id !== PURCHASE) return payment;
  const refunded = { ...payment, ...confirmed(payment, payment.taken) };
  const without = (kept: number) => ({ ...payment, ...confirmed(payment, payment.taken - kept) });
  switch (state) {
    case 'cancelPaddle':
    case 'cancelPaddleCharge':
    case 'cancelPaddleSettled':
    case 'cancelSettled':
    case 'cancelLater':
      return refunded;
    case 'cancelKept':
    case 'cancelCoveredNoProof':
      return without(1430);
    case 'cancelCovered':
      return without(1600);
    case 'cancelCoveredLess':
      return without(1000);
    case 'cancelPending':
    case 'cancelRepeat':
      return { ...payment, open: { look: 'requested', cents: payment.taken } };
    case 'cancelAwaiting':
      return { ...payment, open: { look: 'awaiting', cents: payment.taken } };
    case 'cancelCloseUnrelated':
      return without(payment.taken - 1000);
    case 'cancelReopenedRefunded':
      return { ...without(1900), heard: '2026-12-11T08:30:00Z' };
    case 'cancelReopenedDeclined':
      return {
        ...payment,
        heard: '2026-12-11T08:30:00Z',
        open: { look: 'declined', cents: payment.taken },
      };
    case 'cancelCloseRefused':
    case 'cancelDeclined':
      return { ...payment, open: { look: 'declined', cents: payment.taken } };
    default:
      return payment;
  }
}

function evidenceFor(state: SupportCancellationState): Sample['evidence'] {
  if (state === 'cancelLater') return { [PURCHASE]: [LATE_ENTRY] };
  if (state === 'cancelNoticeLater')
    return {
      [PURCHASE]: [
        {
          ...LATE_ENTRY,
          id: 'e2',
          kind: 'laterReported',
          on: null,
          source: 'Buyer’s email, ticket 4320',
          dated: '2026-12-10',
          at: '2026-12-10T16:04:00Z',
        },
        { ...LATE_ENTRY, on: '2026-12-02', dated: '2026-12-03', at: '2026-12-03T09:12:00Z' },
      ],
    };
  const onTime: Evidence = {
    ...LATE_ENTRY,
    kind: 'onTime',
    on: null,
    dated: '2026-11-28',
    at: '2026-12-10T09:01:00Z',
  };
  if (state === 'cancelNoticeCorrected')
    return {
      [PURCHASE]: [
        {
          ...LATE_ENTRY,
          id: 'e2',
          kind: 'notProven',
          on: null,
          source: 'Paddle email, ticket 4325',
          dated: '2026-12-11',
          at: '2026-12-11T09:32:00Z',
          agent: AGENT,
          corrects: { id: 'e1', why: 'Paddle’s email was about another transaction' },
        },
        onTime,
      ],
    };
  const onTimeThen = { ...onTime, dated: '2026-11-11' };
  if (state === 'cancelReopenedInTime')
    return {
      [PURCHASE]: [
        {
          ...LATE_ENTRY,
          id: 'e2',
          kind: 'laterGiven',
          on: '2026-12-12',
          source: 'Paddle email, ticket 4331',
          dated: '2026-12-11',
          at: '2026-12-11T10:05:00Z',
        },
        onTimeThen,
      ],
    };
  if (LATE_REQUESTS.includes(state) && state !== 'cancelCloseInvalid')
    return { [PURCHASE]: [onTimeThen] };
  if (state === 'cancelSettled' || state === 'cancelNoticeCorrect') return { [PURCHASE]: [onTime] };

  return {};
}

export type Asking =
  | 'new'
  | 'sent'
  | 'handoff'
  | 'acknowledged'
  | 'kept'
  | 'proof'
  | 'match'
  | 'follow'
  | 'close'
  | 'reopen';

const FILLED_NEW: Form = {
  origin: 'soirely',
  purchase: PURCHASE,
  known: 'yes',
  date: '2026-12-10',
  time: '08:40',
  zone: 'Europe/London',
  gotDate: '2026-12-10',
  gotTime: '08:41',
  keptAt: 'Support ticket 4311',
};

export const BLANK_NEW: Form = { known: 'yes' };

export function newFormAt(state: SupportCancellationState | null): Form | null {
  switch (state) {
    case 'cancelNew':
      return BLANK_NEW;
    case 'cancelNewPaddle':
      return {
        origin: 'paddle',
        purchase: PURCHASE,
        known: 'no',
        gotDate: '2026-12-09',
        gotTime: '15:10',
        keptAt: 'Paddle email, ticket 4309',
      };
    case 'cancelInvalid':
      return { ...FILLED_NEW, date: '', gotTime: '', keptAt: '' };
    case 'cancelUnmatched':
      return { ...FILLED_NEW, purchase: NOT_LISTED };
    case 'cancelSaveFailed':
      return FILLED_NEW;
    default:
      return null;
  }
}

export function closeFormAt(state: SupportCancellationState | null): Form | null {
  switch (state) {
    case 'cancelClose':
      return {};
    case 'cancelCloseInvalid':
      return { what: 'late', reason: 'Sent after the last day', keptAt: 'Support ticket 4311' };
    case 'cancelCloseRefused':
      return {
        what: 'mistake',
        reason: 'Recorded on the wrong organisation',
        keptAt: 'Support ticket 4311',
      };
    case 'cancelCloseUnrelated':
      return {
        what: 'mistake',
        reason: 'The buyer asked how to cancel and did not cancel',
        keptAt: 'Support ticket 4311',
      };
    default:
      return null;
  }
}

export function reopenFormAt(state: SupportCancellationState | null): Form | null {
  return state === 'cancelReopenInvalid'
    ? { why: 'Paddle’s chat with the buyer gave them until 12 Dec' }
    : null;
}

export function startsAtNotice(state: SupportCancellationState | null): boolean {
  return state?.startsWith('cancelNotice') === true;
}

export function noticeFormAt(state: SupportCancellationState | null): Form | null {
  if (state === 'cancelNotice' || state === 'cancelNoticeCorrect') return {};
  if (state === 'cancelNoticeInvalid')
    return { kind: 'late', on: '', source: 'Paddle email, ticket 4288', dated: '2026-12-01' };

  return null;
}

const NAMES: Record<SupportCancellationState, string> = {
  cancelEmpty: 'No cancellation recorded, on a Solo plan',
  cancelSoirely: 'Sent to Soirely Support: passed to Paddle, Paddle’s answer still to come',
  cancelPaddle:
    'Sent to Paddle, with the sending date and notice evidence missing: ended and refunded there, open until the acknowledgement is recorded',
  cancelPaddleCharge:
    'Sent to Paddle, sending date not known: open while a charge since the purchase is not refunded',
  cancelPaddleSettled:
    'Settled with the sending date not known: acknowledged, ended and refunded in full',
  cancelPending: 'Open while Paddle has not confirmed the refund: the due date stays',
  cancelAwaiting: 'Open while a £390 refund waits for another agent: the due date stays',
  cancelHandoffFailed: 'The handoff to Paddle failed: open, with what to do next',
  cancelDeclined: 'Paddle declined a refund still owed: open, with Legal told',
  cancelKept:
    'Paddle kept part while Legal waits for its written confirmation: the rest is still owed',
  cancelCovered: 'Confirmation and proof recorded, Paddle kept more than allowed: open',
  cancelCoveredLess: 'Confirmation and proof recorded, Paddle kept less than allowed: settled',
  cancelCoveredNoProof:
    'Confirmation recorded, no proof on the case: the refund is still in full until it is added',
  cancelLater: 'Ended a day after it was sent, with a renewal charged later the same day',
  cancelRepeat: 'Two repeat messages on one case: the first sending time stays, one refund',
  cancelSettled: 'Settled: ended, acknowledged and refunded',
  cancelClose: 'Close without a refund, blank, on a request sent after the last day',
  cancelCloseInvalid: 'Refused as late, not saved: the last day and Legal’s review are missing',
  cancelCloseRefused: 'Recorded by mistake, not saved: Paddle ended the plan and a refund is owed',
  cancelCloseUnrelated:
    'Recorded by mistake, ready to close: a refund made before the case is for something else',
  cancelClosed: 'Closed without a refund: refused as late, with the decision kept',
  cancelClosedMistake: 'Closed without a refund: recorded by mistake',
  cancelReopenInvalid: 'Reopen on new evidence, not saved: where it is kept is missing',
  cancelReopened: 'Reopened by Support on new evidence: the closure stays in the history',
  cancelReopenedInTime: 'Open again by itself: a corrected last day shows the request was in time',
  cancelReopenedEnded: 'Open again by itself: Paddle ended the plan on a case closed as a mistake',
  cancelReopenedDeclined:
    'Open again by itself: Paddle declined a refund on a case closed as a mistake',
  cancelReopenedRefunded:
    'Open again by itself: Paddle refunded part of a case closed as a mistake',
  cancelNew: 'Record a cancellation, blank',
  cancelNewPaddle: 'Record one sent to Paddle, with the sending date not known yet',
  cancelInvalid: 'Record refused before sending: three answers missing',
  cancelUnmatched: 'The purchase is not on this organisation: nothing saved, with the reason',
  cancelSaveFailed: 'Soirely did not answer Record: press it again, and there is still one case',
  cancelNotice: 'Notice evidence against one payment, blank, with no cancellation',
  cancelNoticeInvalid: 'Notice evidence refused: a late notice needs the date it was received',
  cancelNoticeLater: 'Notice evidence with an unverified later last day: the route stays up',
  cancelNoticeCorrect: 'Correct a notice entry, blank',
  cancelNoticeCorrected:
    'A corrected notice entry: the first stays as superseded, and the longest limit applies',
  cancelSectionFailed: 'Cancellations did not load, with Try again; the rest show',
  cancelNoBilling: 'Staff without the billing permission: the web’s not-found page',
};

export const supportCancellationAt = (state: SupportCancellationState) =>
  `/demo/support/billing?state=${state}`;

export const SUPPORT_CANCELLATION_PAGES: readonly {
  name: string;
  states: readonly DemoLink[];
}[] = [
  {
    name: 'Immediate cancellations on Billing in the support console (sc-202823)',
    states: SUPPORT_CANCELLATION_STATES.map((state) => ({
      to: supportCancellationAt(state),
      name: NAMES[state],
    })),
  },
];
