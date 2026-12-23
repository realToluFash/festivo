import { dayIn } from '../routes/app/events/shareArea.ts';
import { yearAfter } from './cancelNow.ts';
import type { DemoLink } from './settings.ts';
import { type Invoice, PLAN_NAMES, type SupportBilling, day, sampleFor } from './supportBilling.ts';
import { AGENT, NOW, OTHER_AGENT, atLine } from './supportCredits.ts';
import {
  type Payment,
  type RefundAnswer,
  type RefundAsked,
  answered,
  canRefund,
  cash,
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
  'cancelSeparate',
  'cancelMoved',
  'cancelJoined',
  'cancelSettled',
  'cancelClose',
  'cancelCloseInvalid',
  'cancelCloseRefused',
  'cancelCloseUnrelated',
  'cancelCloseNoNotice',
  'cancelCloseNoReview',
  'cancelCloseReviewOpen',
  'cancelCloseReviewed',
  'cancelClosed',
  'cancelClosedMistake',
  'cancelReopen',
  'cancelReopenInvalid',
  'cancelReopened',
  'cancelReopenedInTime',
  'cancelReopenedNotice',
  'cancelReopenedNoNotice',
  'cancelReopenedSent',
  'cancelReopenedEnded',
  'cancelReopenedDeclined',
  'cancelReopenedRefunded',
  'cancelSentCorrect',
  'cancelSentBefore',
  'cancelPurchaseCorrect',
  'cancelNew',
  'cancelNewPaddle',
  'cancelNewLater',
  'cancelNewUnsure',
  'cancelNewSeparate',
  'cancelNewSeparateRefused',
  'cancelNewEarlier',
  'cancelNewBefore',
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

export interface SentBefore {
  sent: Sent;
  proof: string | null;
  why: string;
  at: string;
  agent: string;
}

export interface Message {
  origin: Origin;
  sent: Sent | null;
  sentProof: string | null;
  sentBefore: readonly SentBefore[];
  keptAt: string;
  received: string;
  handoff: Handoff;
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
const MOVED = ['moved', 'Moved to another cancellation'] as const;
export type Closing = (typeof CLOSINGS)[number][0] | (typeof MOVED)[0];

export function closingName(what: Closing): string {
  return nameIn([...CLOSINGS, MOVED], what);
}

export interface Reopening {
  why: string;
  keptAt: string;
  at: string;
  by: string;
}

export interface Closure {
  what: Closing;
  lastDay: string | null;
  legal: string | null;
  reason: string;
  keptAt: string;
  at: string;
  agent: string;
  reopened: Reopening | null;
  movedTo?: string;
}

export interface PurchaseBefore {
  invoiceId: string;
  sent: Sent | null;
  kept: Cancellation['kept'];
  proof: Cancellation['proof'];
  separate: string | null;
  why: string;
  evidence: string;
  at: string;
  agent: string;
}

export interface Cancellation extends Message {
  id: string;
  invoiceId: string;
  acknowledged: Acknowledged | null;
  ended: string | null;
  kept: { cents: number; evidence: string } | null;
  proof: { information: string; request: string } | null;
  separate: string | null;
  purchaseBefore: readonly PurchaseBefore[];
  repeats: readonly Message[];
  followUps: readonly FollowUp[];
  closures: readonly Closure[];
}

const COUNTRIES = {
  GB: { name: 'the UK', where: 'uk', zone: 'Europe/London' },
  FR: { name: 'France', where: 'eea', zone: 'Europe/Paris' },
  NG: { name: 'Nigeria', where: 'nigeria', zone: null },
  CA: { name: 'Canada', where: 'elsewhere', zone: null },
} as const;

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
  country: keyof typeof COUNTRIES;
  orgZoneAtPurchase: string;
  renewal: boolean;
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

export function effectiveOn(one: Cancellation): string | null {
  return one.sent?.date ?? null;
}

interface SentDay {
  day: string;
  words: string;
}

/** Legal on sc-134204: a request is late by the purchase's own calendar, never the buyer's clock. A time not known counts from the start of the buyer's day. */
function sentDayFor(one: Cancellation, purchase: Purchase): SentDay | null {
  const { sent } = one;
  if (sent == null) return null;
  const zone = COUNTRIES[purchase.country].zone ?? purchase.orgZoneAtPurchase;
  const on = dayIn(new Date(instantOf(sent)).toISOString(), zone);
  const words = `The buyer sent it on ${day(sent.date)}`;
  if (on === sent.date) return { day: on, words };
  const was = sent.time === '' ? 'counts as' : 'was';

  return { day: on, words: `${words}, which ${was} ${day(on)} in ${nameIn(ZONES, zone)}` };
}

export function refundDueOn(one: Cancellation): string | null {
  const effective = effectiveOn(one);

  return effective == null ? null : addDays(effective, REFUND_DAYS);
}

export function mostKept(
  taken: number,
  purchase: Purchase,
  sent: Sent,
): { cents: number; full: number; of: number } {
  const startsAt = Date.parse(purchase.startsAt);
  const start = purchase.renewal ? startsAt : Math.max(startsAt, Date.parse(purchase.paidAt));
  const of = Math.round(
    (Date.parse(`${purchase.to}T00:00:00Z`) - Date.parse(`${purchase.from}T00:00:00Z`)) / DAY_MS,
  );
  const full = Math.min(of, Math.max(0, Math.floor((instantOf(sent) - start) / DAY_MS)));

  return { cents: Math.floor((taken * full) / of), full, of };
}

export type Coverage = string | null;

export function isCovered(purchase: Purchase, coverage: Coverage): boolean {
  return coverage != null && purchase.paidAt.slice(0, 10) >= coverage;
}

export function shareAllowed(
  one: Cancellation,
  purchase: Purchase,
  payment: Payment,
  coverage: Coverage,
  isDueInFull = false,
): { cents: number; words: string } {
  const nothing = (words: string) => ({ cents: 0, words });
  if (isDueInFull)
    return nothing(
      'The refund is in full: an earlier cancellation already asks for this charge back.',
    );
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
  if (purchase.renewal)
    return nothing(
      'The refund is in full: this payment is a renewal. Ask Legal whether Paddle may keep a share.',
    );
  if (one.proof == null) return nothing('The refund is in full until the proof is on the case.');
  const { cents, full, of } = mostKept(payment.taken, purchase, one.sent);

  return {
    cents,
    words: `${cash(cents, payment.currency)} at most: ${String(full)} full ${full === 1 ? 'day' : 'days'} of ${String(of)}, each 24 hours from the start of the period to the message.`,
  };
}

export function keptNow(one: Cancellation, payment: Payment): number {
  return Math.min(one.kept?.cents ?? 0, Math.max(0, payment.taken - payment.refunded));
}

export function keptWords(one: Cancellation, payment: Payment): string {
  if (one.kept == null) return CANCELLATION_WORDS.keptNone;
  const money = (cents: number) => cash(cents, payment.currency);
  const now = keptNow(one, payment);
  const amount =
    now === one.kept.cents
      ? money(now)
      : now === 0
        ? `Nothing now: the ${money(one.kept.cents)} recorded has since been returned`
        : `${money(now)} now: ${money(one.kept.cents - now)} of the ${money(one.kept.cents)} recorded has since been returned`;

  return `${amount} · ${one.kept.evidence}`;
}

export function dueBack(
  one: Cancellation,
  purchase: Purchase,
  payment: Payment,
  coverage: Coverage,
  isDueInFull = false,
): number {
  const allowed = shareAllowed(one, purchase, payment, coverage, isDueInFull).cents;

  return payment.taken - Math.min(keptNow(one, payment), allowed);
}

function paidWhen(invoiceId: string, purchases: readonly Purchase[]): number {
  return Date.parse(purchases.find((purchase) => purchase.invoiceId === invoiceId)?.paidAt ?? '');
}

/** A day with no time is before a moment only when the whole day is: its start is the rule for a share, not proof of the order. */
function isBefore(sent: Sent, at: number): boolean {
  return sent.time === ''
    ? instantOf({ ...sent, date: addDays(sent.date, 1) }) <= at
    : instantOf(sent) < at;
}

function isSentBefore(
  sent: Sent | null,
  invoiceId: string,
  purchases: readonly Purchase[],
): boolean {
  return sent != null && isBefore(sent, paidWhen(invoiceId, purchases));
}

function isEarlier(sent: Sent | null, other: Sent | null): boolean {
  return sent != null && other != null && isBefore(sent, instantOf(other));
}

function isWrittenBefore(
  one: Cancellation,
  invoiceId: string,
  purchases: readonly Purchase[],
): boolean {
  return messagesOn(one).some(({ sent }) => isSentBefore(sent, invoiceId, purchases));
}

function owedSince(one: Cancellation, purchases: readonly Purchase[]): number {
  return one.sent == null ? paidWhen(one.invoiceId, purchases) : instantOf(one.sent);
}

export function laterCharges(
  one: Cancellation,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Payment[] {
  const since = owedSince(one, purchases);

  return payments.filter(
    (payment) =>
      payment.invoice.id !== one.invoiceId &&
      (payment.invoice.status === 'paid' || payment.invoice.status === 'refunded') &&
      paidWhen(payment.invoice.id, purchases) > since,
  );
}

export interface Left {
  key: string;
  words: string;
}

export function refundsFor(one: Cancellation, payment: Payment): Payment {
  const answers = (payment.answers ?? [])
    .filter((answer) => answer.forCase === one.id)
    .sort((a, b) => a.at.localeCompare(b.at));
  const last = answers.at(-1);
  const { open } = payment;
  const its = open != null && open.look !== 'declined' && open.forCase === one.id;

  return {
    ...payment,
    refunded: answers.reduce((sum, { look, cents }) => sum + (look === 'refunded' ? cents : 0), 0),
    open: its ? open : last?.look === 'declined' ? { look: 'declined', cents: last.cents } : null,
    answers,
  };
}

function refundLeft(
  one: Cancellation,
  payment: Payment,
  owed: number,
  subject: string,
  kept = false,
): string | null {
  const still = owed - payment.refunded;
  if (still <= 0) return null;
  const money = (cents: number) => cash(cents, payment.currency);
  const its = refundsFor(one, payment);
  const asked = money(its.open?.cents ?? 0);
  const rest = still - (its.open?.cents ?? 0);
  const more = rest > 0 ? ` Another ${money(rest)} is owed and not asked for yet.` : '';
  const ofIt = rest > 0 ? ` ${money(rest)} of it is not asked for yet.` : '';
  const other =
    payment.open != null && underWay(payment) && payment.open.forCase !== one.id
      ? ` The ${money(payment.open.cents)} refund under way on this payment is not matched to this case.`
      : '';
  switch (lookOf(its)) {
    case 'requested':
      return `${subject}: Paddle has not confirmed the refund of ${asked} yet.${more}`;
    case 'awaiting':
      return `${subject}: the refund of ${asked} waits for another agent’s approval.${more}`;
    case 'declined':
      return `${subject}: Paddle declined the refund of ${asked}, and ${money(still)} is still owed.${ofIt} Take it back to Paddle and tell Legal.${other}`;
    case 'unmade':
      return `${subject}: Paddle holds no refund of ${asked}, and ${money(still)} is still owed. Ask for it again.${other}`;
    case 'partly':
      return kept
        ? `${subject}: Paddle refunded ${money(its.refunded)}, and ${money(still)} is still owed. Take it back to Paddle and tell Legal.${other}`
        : `${subject}: Paddle refunded ${money(its.refunded)}. Another ${money(still)} is owed and not asked for yet.${other}`;
    default:
      return `${subject}: ${money(still)} is owed, and no refund for this case is asked for yet.${other}`;
  }
}

function leftElsewhere(payment: Payment, subject: string, number: string): string | null {
  const still = payment.taken - payment.refunded;

  return still <= 0
    ? null
    : `${subject}: ${cash(still, payment.currency)} is still owed. The cancellation of invoice ${number} shows the balance, and this case stays open until it is refunded in full.`;
}

export function outstanding(
  one: Cancellation,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
  coverage: Coverage = null,
  entries: readonly Evidence[] = [],
  cases: readonly Cancellation[] = [one],
): Left[] {
  const left: Left[] = [];
  const add = (key: string, words: string | null) => {
    if (words != null) left.push({ key, words });
  };
  const effective = effectiveOn(one);
  if (isWrittenBefore(one, one.invoiceId, purchases))
    add('purchase', CANCELLATION_WORDS.purchaseWrong);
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
    add(
      'refund',
      refundLeft(
        one,
        bought,
        dueBack(one, purchase, bought, coverage, isDueInFull(one, cases, payments, purchases)),
        'The purchase',
        keptNow(one, bought) > 0,
      ),
    );
  for (const charge of laterCharges(one, payments, purchases)) {
    const subject = `The later charge of ${day(charge.invoice.issued)}`;
    const holder = holderOf(charge.invoice.id, cases, payments, purchases);
    const words =
      holder == null || holder.id === one.id
        ? refundLeft(one, charge, charge.taken, subject)
        : leftElsewhere(charge, subject, numberOf(holder.invoiceId, purchases));
    add(
      `later-${charge.invoice.id}`,
      words != null && effective == null
        ? `${words} If the buyer wrote after it, record when it was sent.`
        : words,
    );
  }
  if (left.length > 0 && purchase != null && lastDayUnknown(purchase, entries)) {
    const sent = sentDayFor(one, purchase);
    const inTime = sent != null && sent.day <= leastLastDay(purchase, entries);
    if (!inTime)
      add(
        'notice',
        'Nothing proves the notice arrived, so the last day to cancel is not known. Add notice evidence under Payments and invoices when there is some.',
      );
  }

  return left;
}

export function messagesOn(one: Cancellation): readonly Message[] {
  const { origin, sent, sentProof, sentBefore, keptAt, received, handoff } = one;

  return [{ origin, sent, sentProof, sentBefore, keptAt, received, handoff }, ...one.repeats];
}

/** The earliest known message leads, with its own facts. One not dated yet keeps its place: a repeat never stands in for it. */
function ledByFirst(one: Cancellation, messages: readonly Message[]): Cancellation {
  const [first] = messages;
  if (first == null) return one;
  const lead = messages.reduce(
    (held, each) => (isEarlier(each.sent, held.sent) ? each : held),
    first,
  );

  return { ...one, ...lead, repeats: messages.filter((each) => each !== lead) };
}

export function heldAs(
  one: Cancellation,
  message: Pick<Message, 'origin' | 'keptAt'>,
): Message | null {
  return (
    messagesOn(one).find(
      (held) => held.origin === message.origin && held.keptAt === message.keptAt,
    ) ?? null
  );
}

export function withMessage(one: Cancellation, message: Message): Cancellation {
  return heldAs(one, message) == null ? ledByFirst(one, [...messagesOn(one), message]) : one;
}

export function numberOf(invoiceId: string, purchases: readonly Purchase[]): string {
  return purchases.find((purchase) => purchase.invoiceId === invoiceId)?.number ?? '';
}

function withPurchase(
  one: Cancellation,
  invoiceId: string,
  number: string,
  why: string,
  evidence: string,
): Cancellation {
  const { invoiceId: was, sent, kept, proof, separate } = one;
  const by = { at: NOW, agent: AGENT };
  const next: Cancellation = {
    ...one,
    invoiceId,
    kept: null,
    proof: null,
    separate: null,
    purchaseBefore: [
      { invoiceId: was, sent, kept, proof, separate, why, evidence, ...by },
      ...one.purchaseBefore,
    ],
  };

  return closedAs(one) == null
    ? next
    : reopen(next, {
        why: `The purchase was corrected to invoice ${number}`,
        keptAt: evidence,
        at: NOW,
        by: AGENT,
      });
}

function ledWith(one: Cancellation, message: Message): Cancellation {
  const messages = [...messagesOn(one), message];

  return ledByFirst(one, [
    ...messages.filter(({ sent }) => sent != null),
    ...messages.filter(({ sent }) => sent == null),
  ]);
}

export function isFirstOn(one: Cancellation, message: Message): boolean {
  return !ledWith(one, message).repeats.includes(message);
}

export function movedBy(
  one: Cancellation,
  message: Message,
  invoiceId: string,
  number: string,
  evidence: string,
): Cancellation {
  const why = isFirstOn(one, message)
    ? CANCELLATION_WORDS.repeated
    : CANCELLATION_WORDS.repeatedLater;

  return ledWith(withPurchase(one, invoiceId, number, why, evidence), message);
}

const withMessageOn = (held: Cancellation, message: Message) => withMessage(held, message);

function joinedBy(into: Cancellation, from: Cancellation): Cancellation {
  const next = messagesOn(from).reduce<Cancellation>(withMessageOn, into);

  return {
    ...next,
    acknowledged: into.acknowledged ?? from.acknowledged,
    ended: into.ended ?? from.ended,
  };
}

export function caseOn(invoiceId: string, cases: readonly Cancellation[]): Cancellation | null {
  return cases.find((one) => one.invoiceId === invoiceId && !isMoved(one)) ?? null;
}

export function withCorrectedPurchase(
  cases: readonly Cancellation[],
  from: Cancellation,
  invoiceId: string,
  purchases: readonly Purchase[],
  why: string,
  evidence: string,
): readonly Cancellation[] {
  const into = caseOn(invoiceId, cases);
  const number = numberOf(invoiceId, purchases);
  if (into == null)
    return cases.map((one) =>
      one.id === from.id ? withPurchase(one, invoiceId, number, why, evidence) : one,
    );
  const closure: Closure = {
    what: 'moved',
    lastDay: null,
    legal: null,
    reason: why,
    keptAt: evidence,
    at: NOW,
    agent: AGENT,
    reopened: null,
    movedTo: into.id,
  };

  return cases.map((one) => {
    if (one.id === into.id) return joinedBy(into, from);

    return one.id === from.id ? { ...one, closures: [closure, ...one.closures] } : one;
  });
}

export function relinked(payment: Payment, from: string, into: string): Payment {
  const relink = <T extends { forCase?: string | null }>(each: T): T =>
    each.forCase === from ? { ...each, forCase: into } : each;

  return {
    ...payment,
    open: payment.open == null ? null : relink(payment.open),
    ...(payment.answers == null ? {} : { answers: payment.answers.map(relink) }),
  };
}

export function sameSent(a: Sent | null, b: Sent | null): boolean {
  return a?.date === b?.date && a?.time === b?.time && a?.zone === b?.zone;
}

export function withSent(
  one: Cancellation,
  index: number,
  sent: Sent,
  proof: string,
  why: string,
): Cancellation {
  return ledByFirst(
    one,
    messagesOn(one).map((each, at) =>
      at === index
        ? {
            ...each,
            sent,
            sentProof: proof,
            sentBefore:
              each.sent == null
                ? each.sentBefore
                : [
                    { sent: each.sent, proof: each.sentProof, why, at: NOW, agent: AGENT },
                    ...each.sentBefore,
                  ],
          }
        : each,
    ),
  );
}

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

function noNotice(entries: readonly Evidence[]): boolean {
  return (
    latestDay(entries, 'late') == null &&
    (hasStanding(entries, 'missing', 'lateUnknown', 'notProven') || !hasStanding(entries, 'onTime'))
  );
}

export function readsAs(purchase: Purchase, entries: readonly Evidence[]): string {
  const late = latestDay(entries, 'late');
  const given = latestDay(entries, 'laterGiven');
  const base = hasStanding(entries, 'laterReported')
    ? 'A later last day is reported and not verified, so the buyer’s route stays up'
    : late != null
      ? `Notice received late, on ${day(late)}`
      : lastDayUnknown(purchase, entries)
        ? 'No verified notice, so the last day is not known'
        : noNotice(entries)
          ? 'No verified notice, so the longest limit applies'
          : 'Notice received on time';

  return given == null ? base : `${base}. Later last day given to the buyer: ${day(given)}`;
}

function whereBought(purchase: Purchase) {
  return COUNTRIES[purchase.country].where;
}

function reviewedByPurchase(purchase: Purchase): boolean {
  const where = whereBought(purchase);

  return where !== 'uk' && where !== 'nigeria';
}

export function needsLegal(purchase: Purchase, entries: readonly Evidence[]): boolean {
  return (
    reviewedByPurchase(purchase) ||
    !hasStanding(entries, 'onTime') ||
    hasStanding(entries, 'late', 'lateUnknown', 'missing', 'notProven')
  );
}

export function legalHelp(purchase: Purchase): string {
  return reviewedByPurchase(purchase)
    ? `Needed for a purchase in ${COUNTRIES[purchase.country].name}, even when the notice came on time.`
    : 'Needed here: no proof the notice came on time.';
}

function lastOfYearBeginning(date: string): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCFullYear(at.getUTCFullYear() + 1);

  return addDays(at.toISOString().slice(0, 10), -1);
}

/** Legal on sc-134204: with no verified notice, 12 months after the 14th day in the EU and EEA, and 12 months beginning with it in the UK. None is agreed elsewhere. */
function longestLastDay(purchase: Purchase): string | null {
  const fourteenth = addDays(purchase.from, REFUND_DAYS);
  switch (whereBought(purchase)) {
    case 'eea':
      return yearAfter(fourteenth);
    case 'uk':
      return lastOfYearBeginning(fourteenth);
    case 'nigeria':
    case 'elsewhere':
      return null;
  }
}

function lateLastDay(purchase: Purchase, received: string): string {
  return addDays(received, whereBought(purchase) === 'uk' ? REFUND_DAYS - 1 : REFUND_DAYS);
}

export function lastDayUnknown(purchase: Purchase, entries: readonly Evidence[]): boolean {
  return noNotice(entries) && longestLastDay(purchase) == null;
}

export function leastLastDay(purchase: Purchase, entries: readonly Evidence[]): string {
  const late = latestDay(entries, 'late');
  const days = [
    addDays(purchase.from, REFUND_DAYS),
    noNotice(entries) ? longestLastDay(purchase) : null,
    late == null ? null : lateLastDay(purchase, late),
    latestDay(entries, 'laterGiven'),
  ];

  return (
    days
      .flatMap((one) => (one == null ? [] : [one]))
      .sort()
      .at(-1) ?? purchase.from
  );
}

export function casePayments(
  one: Cancellation,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Payment[] {
  return [
    ...payments.filter((payment) => payment.invoice.id === one.invoiceId),
    ...laterCharges(one, payments, purchases),
  ];
}

function answersFor(
  one: Cancellation,
  payments: readonly Payment[],
): { payment: Payment; answer: RefundAnswer }[] {
  return payments.flatMap((payment) =>
    (payment.answers ?? [])
      .filter((answer) => answer.forCase === one.id)
      .map((answer) => ({ payment, answer })),
  );
}

function underWay(payment: Payment): boolean {
  return payment.open?.look === 'requested' || payment.open?.look === 'awaiting';
}

function paddleActed(
  one: Cancellation,
  purchase: Purchase,
  payments: readonly Payment[],
): Reopening | null {
  const acts: Reopening[] = answersFor(one, payments).map(({ payment, answer }) => ({
    why: `Paddle ${answer.look} ${answer.look === 'declined' ? 'a refund of ' : ''}${cash(answer.cents, payment.currency)} for this case`,
    keptAt:
      answer.adjustment == null
        ? `invoice ${payment.invoice.number}`
        : `Paddle adjustment ${answer.adjustment}`,
    at: answer.at,
    by: answer.matchedBy == null ? 'Paddle' : `Paddle, matched by ${answer.matchedBy}`,
  }));
  if (one.ended != null)
    acts.push({
      why: 'Paddle ended the plan for this request',
      keptAt: `Paddle transaction ${purchase.transaction}`,
      at: one.ended,
      by: 'Paddle',
    });

  return acts.sort((a, b) => a.at.localeCompare(b.at))[0] ?? null;
}

function shownInTime(
  one: Cancellation,
  closure: Closure,
  purchase: Purchase,
  entries: readonly Evidence[],
): Reopening | null {
  const sent = sentDayFor(one, purchase);
  if (sent == null || closure.lastDay == null) return null;
  const least = leastLastDay(purchase, entries);
  const last = [closure.lastDay, least].sort().at(-1) ?? '';
  const unknown = lastDayUnknown(purchase, entries);
  if (sent.day > last && !unknown) return null;
  const why =
    sent.day > last
      ? 'Nothing proves the notice arrived now, so the last day is not known'
      : `${sent.words}, and the last day was ${day(last)}`;
  const [corrected] = one.sentBefore;
  if (sent.day <= closure.lastDay)
    return {
      why,
      keptAt: one.sentProof ?? one.keptAt,
      at: corrected?.at ?? NOW,
      by: corrected?.agent ?? AGENT,
    };
  const unproven = noNotice(entries) && (unknown || least === longestLastDay(purchase));
  const entry = standing(entries).find(
    ({ kind, on }) =>
      (unproven && (kind === 'missing' || kind === 'lateUnknown' || kind === 'notProven')) ||
      (on != null &&
        ((kind === 'laterGiven' && on === least) ||
          (kind === 'late' && lateLastDay(purchase, on) === least))),
  );

  return entry == null
    ? { why, keptAt: one.keptAt, at: NOW, by: AGENT }
    : { why, keptAt: entry.source, at: entry.at, by: entry.agent };
}

/** Returns the same list when nothing opens: Support Billing sets state while rendering whenever it differs. */
export function withReopenings(
  cases: readonly Cancellation[],
  purchases: readonly Purchase[],
  payments: readonly Payment[],
  evidence: Readonly<Record<string, readonly Evidence[]>>,
): readonly Cancellation[] {
  const next = cases.map((one) => {
    const closure = closedAs(one);
    const purchase = purchases.find((each) => each.invoiceId === one.invoiceId);
    if (closure == null || purchase == null) return one;
    const found =
      closure.what === 'mistake'
        ? paddleActed(one, purchase, payments)
        : shownInTime(one, closure, purchase, evidence[one.invoiceId] ?? []);
    if (found == null) return one;
    const at = found.at > closure.at ? found.at : NOW;

    return reopen(one, { ...found, at });
  });

  return next.some((one, index) => one !== cases[index]) ? next : cases;
}

export function reopen(one: Cancellation, reopened: Reopening): Cancellation {
  return {
    ...one,
    closures: one.closures.map((each, index) => (index === 0 ? { ...each, reopened } : each)),
  };
}

export function opensAgain(
  one: Cancellation,
  purchases: readonly Purchase[],
  payments: readonly Payment[],
  evidence: Readonly<Record<string, readonly Evidence[]>>,
): boolean {
  return withReopenings([one], purchases, payments, evidence)[0] !== one;
}

export function closedAs(one: Cancellation): Closure | null {
  const [closure] = one.closures;

  return closure?.reopened == null ? (closure ?? null) : null;
}

export function isMoved(one: Cancellation): boolean {
  return closedAs(one)?.what === 'moved';
}

function claims(
  one: Cancellation,
  invoiceId: string,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): boolean {
  return laterCharges(one, payments, purchases).some((each) => each.invoice.id === invoiceId);
}

export function holderOf(
  invoiceId: string,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Cancellation | null {
  const open = cases.filter((one) => closedAs(one) == null);
  const [earliest] = open
    .filter((one) => claims(one, invoiceId, payments, purchases))
    .sort((a, b) => owedSince(a, purchases) - owedSince(b, purchases));

  return open.find((one) => one.invoiceId === invoiceId) ?? earliest ?? null;
}

function othersOwed(
  one: Cancellation,
  invoiceId: string,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Cancellation[] {
  return cases.filter(
    (each) =>
      each.id !== one.id && closedAs(each) == null && claims(each, invoiceId, payments, purchases),
  );
}

export function isDueInFull(
  one: Cancellation,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): boolean {
  return othersOwed(one, one.invoiceId, cases, payments, purchases).length > 0;
}

export function dueFor(
  one: Cancellation,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): { on: string | null; from: Cancellation | null } {
  const own = refundDueOn(one);
  const [first] = payments
    .filter(({ invoice }) => holderOf(invoice.id, cases, payments, purchases)?.id === one.id)
    .flatMap(({ invoice }) => othersOwed(one, invoice.id, cases, payments, purchases))
    .flatMap((from) => {
      const on = refundDueOn(from);

      return on == null ? [] : [{ on, from }];
    })
    .sort((a, b) => a.on.localeCompare(b.on));

  return first != null && (own == null || first.on < own) ? first : { on: own, from: null };
}

/** A refund matched to one case that a payment is owed on counts once, on the case that shows the balance. */
export function readFor(
  one: Cancellation,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Payment[] {
  return payments.map((payment) => {
    const { id } = payment.invoice;
    if (holderOf(id, cases, payments, purchases)?.id !== one.id) return payment;

    return othersOwed(one, id, cases, payments, purchases).reduce(
      (held, each) => relinked(held, each.id, one.id),
      payment,
    );
  });
}

export function paymentsFor(
  one: Cancellation,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Payment[] {
  return payments.filter((payment) => {
    const { id } = payment.invoice;
    const holder = holderOf(id, cases, payments, purchases);
    const isMatched =
      payment.open?.forCase === one.id ||
      (payment.answers ?? []).some((answer) => answer.forCase === one.id);

    return id === one.invoiceId || holder == null || holder.id === one.id || isMatched;
  });
}

export const SEPARATE = 'separate';
export const UNSURE = 'unsure';

export interface Asked {
  answers: readonly { one: Cancellation; how: 'charge' | 'own' | 'moves' | 'later' }[];
  separate: 'offered' | 'refused' | 'no';
  purchase: Purchase;
}

function hasOwnWindow(purchase: Purchase): boolean {
  return !purchase.renewal || (whereBought(purchase) === 'uk' && purchase.interval === 'year');
}

export function noWindowWords(purchase: Purchase): string {
  const where = whereBought(purchase) === 'uk' ? '' : ' outside the UK';

  return `Invoice ${purchase.number} is a ${purchase.interval === 'month' ? 'monthly' : 'yearly'} renewal${where}, with no time to cancel of its own`;
}

export function movesCase(
  one: Cancellation,
  message: Message,
  invoiceId: string,
  purchases: readonly Purchase[],
): boolean {
  return (
    paidWhen(one.invoiceId, purchases) > paidWhen(invoiceId, purchases) &&
    message.sent != null &&
    (one.sent == null ||
      isEarlier(message.sent, one.sent) ||
      isSentBefore(message.sent, one.invoiceId, purchases))
  );
}

export function askedAt(
  form: Form,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Asked | null {
  const purchase = purchases.find((each) => each.invoiceId === form['purchase']);
  if (purchase == null) return null;
  const { invoiceId } = purchase;
  const message = messageFrom(form);
  const own = caseOn(invoiceId, cases);
  const standing = cases.filter(
    (one) => one.id !== own?.id && (closedAs(one)?.what ?? 'late') === 'late',
  );
  const charging = standing
    .filter((one) => claims(one, invoiceId, payments, purchases))
    .map((one) => ({ one, how: 'charge' as const }));
  const after = standing
    .filter((one) => paidWhen(one.invoiceId, purchases) > paidWhen(invoiceId, purchases))
    .map((one) => ({
      one,
      how: movesCase(one, message, invoiceId, purchases) ? ('moves' as const) : ('later' as const),
    }));
  const others = own == null ? [...charging, ...after] : charging;
  if (others.length === 0) return null;

  return {
    answers: own == null ? others : [...others, { one: own, how: 'own' }],
    separate: own != null ? 'no' : hasOwnWindow(purchase) ? 'offered' : 'refused',
    purchase,
  };
}

export function heldIn(
  cases: readonly Cancellation[],
  message: Pick<Message, 'origin' | 'keptAt'>,
): Cancellation | null {
  return cases.find((one) => !isMoved(one) && heldAs(one, message) != null) ?? null;
}

export function caseToJoin(
  form: Form,
  message: Message,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Cancellation | null {
  const held = heldIn(cases, message);
  if (held != null) return held;
  const asked = askedAt(form, cases, payments, purchases);
  if (asked == null) return caseOn(form['purchase'] ?? '', cases);

  return asked.answers.find(({ one }) => one.id === form['belongs'])?.one ?? null;
}

export function caseFor(
  payment: Payment,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): string | null {
  return holderOf(payment.invoice.id, cases, payments, purchases)?.id ?? null;
}

export interface Unmatched {
  key: string;
  invoiceId: string;
  words: string;
  index: number | null;
}

export function unmatchedOn(payments: readonly Payment[]): Unmatched[] {
  return payments.flatMap((payment) => {
    const { id, number } = payment.invoice;
    const money = (cents: number) => cash(cents, payment.currency);
    const open: Unmatched[] =
      payment.open != null && underWay(payment) && payment.open.forCase == null
        ? [
            {
              key: `${id}:open`,
              invoiceId: id,
              words: `${money(payment.open.cents)} ${payment.open.look === 'awaiting' ? 'awaiting approval' : 'requested'} · invoice ${number}`,
              index: null,
            },
          ]
        : [];
    const answers = (payment.answers ?? []).flatMap((answer, index) =>
      answer.forCase == null
        ? [
            {
              key: `${id}:${String(index)}`,
              invoiceId: id,
              words: `${money(answer.cents)} ${answer.look}, ${day(answer.at.slice(0, 10))} · invoice ${number}`,
              index,
            },
          ]
        : [],
    );

    return [...open, ...answers];
  });
}

/** A mistake closure takes only what Paddle has done, which opens it again; a refund under way has no outcome to contradict it with. */
export function matchable(
  one: Cancellation,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): { listed: Unmatched[]; direct: Payment[] } {
  const closed = closedAs(one);
  const its = casePayments(one, payments, purchases);
  if (closed != null && closed.what !== 'mistake') return { listed: [], direct: [] };

  return {
    listed: unmatchedOn(its).filter((each) => closed == null || each.index != null),
    direct: its.filter(canRefund),
  };
}

export function matched(payment: Payment, item: Unmatched, caseId: string): Payment {
  if (payment.invoice.id !== item.invoiceId) return payment;
  if (item.index == null)
    return payment.open == null
      ? payment
      : { ...payment, open: { ...payment.open, forCase: caseId } };

  return {
    ...payment,
    answers: (payment.answers ?? []).map((answer, index) =>
      index === item.index ? { ...answer, forCase: caseId, matchedBy: AGENT } : answer,
    ),
  };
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

export function messageFrom(form: Form): Message {
  const origin: Origin = form['origin'] === 'paddle' ? 'paddle' : 'soirely';
  const sent = sentFrom(form);

  return {
    origin,
    sent: sent == null || sent.date === '' || sent.zone === '' ? null : sent,
    sentProof: null,
    sentBefore: [],
    keptAt: (form['keptAt'] ?? '').trim(),
    received: utc(form['gotDate'] ?? '', form['gotTime'] ?? ''),
    handoff: origin === 'paddle' ? { kind: 'direct' } : { kind: 'waiting' },
  };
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

function checkBelongs(form: Form, asked: Asked): Errors {
  const picked = form['belongs'] ?? '';
  const evidence = (form['separate'] ?? '').trim();
  if (picked === UNSURE) return { belongs: CANCELLATION_WORDS.unsure };
  if (picked === SEPARATE && asked.separate === 'refused')
    return { belongs: CANCELLATION_WORDS.separateRefused(noWindowWords(asked.purchase)) };
  if (picked === SEPARATE && asked.separate === 'offered') {
    if (evidence === '') return { separate: 'Enter where the evidence is kept.' };

    return evidence.toLowerCase() === (form['keptAt'] ?? '').trim().toLowerCase()
      ? { separate: CANCELLATION_WORDS.separateSame }
      : {};
  }
  const answer = asked.answers.find(({ one }) => one.id === picked);
  if (answer == null) return { belongs: 'Choose which cancellation it is for.' };

  return answer.how === 'moves' ? missing(form, { link: CANCELLATION_WORDS.linkMissing }) : {};
}

function checkOrder(
  form: Form,
  message: Message,
  cases: readonly Cancellation[],
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): Errors {
  const picked = form['purchase'] ?? '';
  const joined = caseToJoin(form, message, cases, payments, purchases);
  const isMoving = joined != null && movesCase(joined, message, picked, purchases);
  const lands = joined == null || isMoving ? picked : joined.invoiceId;
  if (!isSentBefore(message.sent, lands, purchases))
    return isMoving && isWrittenBefore(joined, lands, purchases)
      ? { purchase: CANCELLATION_WORDS.purchaseBeforeHeld(numberOf(joined.invoiceId, purchases)) }
      : {};

  return lands === picked
    ? { purchase: CANCELLATION_WORDS.purchaseBefore }
    : { belongs: CANCELLATION_WORDS.belongsBefore(numberOf(lands, purchases)) };
}

export function checkNew(
  form: Form,
  cases: readonly Cancellation[] = [],
  payments: readonly Payment[] = [],
  purchases: readonly Purchase[] = [],
): Errors {
  const message = messageFrom(form);
  const isHeld = heldIn(cases, message) != null;
  const asked = isHeld ? null : askedAt(form, cases, payments, purchases);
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
  if (asked != null) Object.assign(errors, checkBelongs(form, asked));
  if (!isHeld && ['belongs', 'date', 'time', 'zone'].every((key) => errors[key] == null))
    Object.assign(errors, checkOrder(form, message, cases, payments, purchases));
  pastUtc(form, 'gotDate', 'gotTime', errors);
  const sent = sentFrom(form);
  if (
    sent != null &&
    ['date', 'time', 'zone', 'gotDate', 'gotTime'].every((key) => errors[key] == null) &&
    instantOf(sent) > Date.parse(utc(form['gotDate'] ?? '', form['gotTime'] ?? ''))
  )
    errors['gotDate'] = 'Enter a time after the buyer sent it.';

  return errors;
}

export function checkSentOn(one: Cancellation, purchases: readonly Purchase[]): Check {
  return (form) => {
    const message = messagesOn(one)[Number(form['message'] ?? 0)] ?? one;
    const errors: Record<string, string> = {
      ...checkSent(form, message.origin !== 'paddle'),
      ...missing(form, {
        proof: 'Enter where the evidence is kept.',
        ...(message.sent == null ? {} : { why: 'Enter why it changes.' }),
      }),
    };
    const sent = sentFrom(form);
    if (sent == null || ['date', 'time', 'zone'].some((key) => errors[key] != null)) return errors;
    if (instantOf(sent) > Date.parse(message.received))
      errors['date'] =
        `Enter a date and time before ${atLine(message.received)}, when Soirely had it.`;
    else if (sameSent(sent, message.sent)) errors['date'] = 'This is what is recorded now.';
    else if (purchases.every(({ invoiceId }) => isSentBefore(sent, invoiceId, purchases)))
      errors['date'] = CANCELLATION_WORDS.sentBeforeAll;

    return errors;
  };
}

export function checkPurchase(
  one: Cancellation,
  cases: readonly Cancellation[],
  purchases: readonly Purchase[],
): Check {
  return (form) => {
    const errors = missing(form, {
      purchase: 'Choose the purchase.',
      proof: 'Enter where the evidence is kept. The purchase does not change without it.',
      why: 'Enter what the evidence shows.',
    });
    const invoiceId = form['purchase'] ?? '';
    if (errors['purchase'] != null) return errors;
    const into = caseOn(invoiceId, cases);
    if (isWrittenBefore(one, invoiceId, purchases))
      errors['purchase'] = CANCELLATION_WORDS.purchaseLater;
    else if (into != null && closedAs(into) != null)
      errors['purchase'] = CANCELLATION_WORDS.purchaseClosed(numberOf(invoiceId, purchases));

    return errors;
  };
}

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
  purchase: Purchase,
  payments: readonly Payment[],
  entries: readonly Evidence[],
): string | null {
  if (payments.some((payment) => underWay(payment) && payment.open?.forCase === one.id))
    return 'A refund is already asked for. Wait for its outcome first.';
  if (what === 'mistake')
    return one.ended != null || answersFor(one, payments).length > 0
      ? 'Paddle has acted on this request, so it was not a mistake. Follow up what is still open instead.'
      : null;
  if (one.sent == null)
    return 'The sending date is not known, so it cannot be shown to be late. Record when it was sent first.';

  if (hasStanding(entries, 'laterReported'))
    return 'A later last day is reported and not verified. Correct that entry in Notice evidence first.';

  return lastDayUnknown(purchase, entries)
    ? 'Nothing proves the notice arrived. For a purchase outside the UK, the EU and the EEA, the case stays open until there is notice evidence, however old the request is.'
    : null;
}

export function checkClose(
  one: Cancellation,
  purchase: Purchase,
  payments: readonly Payment[],
  entries: readonly Evidence[],
): Check {
  return (form) => {
    const what = form['what'] ?? '';
    const late = what === 'late';
    const errors = missing(form, {
      what: 'Choose why it closes.',
      ...(late ? { lastDay: 'Enter the last day the buyer could cancel.' } : {}),
      ...(late && needsLegal(purchase, entries)
        ? {
            legal: 'Enter where Legal’s review is kept. The case stays open without it.',
            review: 'Choose what the review says.',
          }
        : {}),
      reason: 'Enter the reason.',
      keptAt: 'Enter where the decision is kept.',
    });
    const block = what === '' ? null : closingBlock(what, one, purchase, payments, entries);
    if (block != null) errors['what'] = block;
    if (late && needsLegal(purchase, entries) && form['review'] === 'open')
      errors['review'] =
        'Legal has to confirm the last day before this can be refused as late. The case stays open until then.';
    if (!late || errors['lastDay'] != null) return errors;
    const lastDay = form['lastDay'] ?? '';
    const least = leastLastDay(purchase, entries);
    const sent = sentDayFor(one, purchase);
    if (sent != null && sent.day <= least)
      errors['lastDay'] =
        `${sent.words}, and the record gives the buyer until ${day(least)}, so it was in time. It cannot be refused as late.`;
    else if (lastDay < least)
      errors['lastDay'] = `Enter ${day(least)} or later: the record gives the buyer until then.`;
    else if (sent != null && sent.day <= lastDay)
      errors['lastDay'] = `${sent.words}, so it was in time. It cannot be refused as late.`;

    return errors;
  };
}

const ADJUSTMENT = /^adj_[0-9a-z]{26}$/u;

export const NOT_IN_LIST = 'other';

export function checkMatch(payments: readonly Payment[], listed: readonly Unmatched[]): Check {
  return (form) => {
    const which = listed.length === 0 ? NOT_IN_LIST : (form['which'] ?? '');
    if (which !== NOT_IN_LIST) return missing(form, { which: 'Choose the refund.' });
    const payment = payments.find((one) => one.invoice.id === form['payment']);
    const errors = missing(form, {
      outcome: 'Choose what Paddle did.',
      payment: 'Choose the payment.',
    });
    const id = (form['adjustment'] ?? '').trim();
    if (id === '') errors['adjustment'] = 'Enter Paddle’s adjustment ID.';
    else if (!ADJUSTMENT.test(id))
      errors['adjustment'] = 'Enter the whole ID: adj_ and 26 letters and digits.';
    else if (payments.some((one) => one.answers?.some((answer) => answer.adjustment === id)))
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
  belongs: 'Which cancellation is it for?',
  belongsTo: (number: string) => `The cancellation of invoice ${number}`,
  belongsLine: (sent: string, isClosed: boolean, how: string) =>
    `First sent: ${sent}.${isClosed ? ' Closed without a refund.' : ''} ${how}`,
  belongsHow: (how: Asked['answers'][number]['how'], number: string, isFirst: boolean) => {
    switch (how) {
      case 'charge':
        return 'This payment is a later charge on it';
      case 'own':
        return 'It is on this payment';
      case 'moves':
        return isFirst
          ? `Its message repeated this one, so the case moves to invoice ${number} and keeps its history`
          : `The first message is already on it. The case moves to invoice ${number} and keeps its history`;
      case 'later':
        return 'It is on a later payment, and stays there';
    }
  },
  separate: 'A separate cancellation',
  separateLine: 'The buyer cancelled this payment on its own, and there is evidence of that',
  separateNo: (why: string) => `Not possible here. ${why}`,
  separateRefused: (why: string) =>
    `${why}. Choose the cancellation this message belongs to, or We cannot tell yet.`,
  separateEvidence: 'Where the evidence of a separate cancellation is kept',
  separateHelp: 'A later payment or a new message does not show it by itself.',
  separateSame:
    'This is the message itself. Enter other evidence that the buyer cancelled this payment on its own.',
  separateShown: 'Separate cancellation shown by',
  unsureName: 'We cannot tell yet',
  unsureLine: 'Nothing is saved. Record shows what is missing',
  unsure:
    'Nothing is saved yet. Missing: evidence of whether this message repeats a cancellation listed here or is a new one. Ask the buyer which payment and which earlier message they mean, and keep the answer.',
  link: 'Where the evidence that links the two messages is kept',
  linkHelp: (isFirst: boolean) =>
    isFirst
      ? 'It has to show that the message on the case repeated this one.'
      : 'It has to show that this message repeated the one on the case, and which purchase they are for.',
  linkMissing: 'Enter where the evidence is kept. The case does not move without it.',
  repeated: 'The message on the case repeated an earlier one',
  repeatedLater: 'A repeat message showed which purchase the case is for',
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
  added: (number: string | null, sent: string) =>
    `Added to the cancellation already recorded for ${number == null ? 'this purchase' : `invoice ${number}`}. The first sending time is ${sent}.`,
  already: (number: string | null) =>
    `This message is already on ${number == null ? 'the case' : `the cancellation of invoice ${number}`}, so nothing changed.`,
  alreadyElsewhere: (number: string) =>
    `If it is for invoice ${number}, use Correct the purchase… on that case.`,
  moved: (from: string, to: string, sent: string, isFirst: boolean) =>
    `Added as ${isFirst ? 'the first' : 'a repeat'} message on the cancellation of invoice ${from}. The case is on invoice ${to} now, and the first sending time is ${sent}.`,
  stillClosed:
    'The case is still closed. If this message shows the closure was wrong, use Reopen on new evidence… on the case.',
  alreadyOther: (number: string | null, act: string) =>
    `This message is already on ${number == null ? 'the case' : `the cancellation of invoice ${number}`} with another sending time, so nothing changed. To change that time, use ${act} on the case.`,
  firstSent: 'First sent',
  effective: 'Effective date',
  effectiveUnknown: 'Not known until the sending date is',
  noneClosed: 'None, closed without a refund',
  sentShown: 'Shown by',
  due: 'Refund due',
  dueLine: 'Approval and Paddle’s review do not move it',
  dueEarlier: (number: string) =>
    `The cancellation of invoice ${number} came first and already asks for this charge back in full, so its date stands`,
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
  later: 'Charges after the message',
  laterUnknown: 'Charges after the purchase',
  laterNone: 'None',
  repeats: 'Repeat messages',
  followUps: 'Follow-ups',
  adjustment: 'Paddle adjustment',
  sentAct: 'Record when it was sent…',
  sentTitle: 'Record when it was sent',
  sentCorrectAct: 'Correct when it was sent…',
  sentCorrectTitle: 'Correct when it was sent',
  sentMessage: 'Message',
  sentNow: 'Recorded now',
  sentNowLine: 'It stays in the history. The earliest message on the case sets the effective date.',
  sentWhy: 'Why it changes',
  sentHistory: 'Sending times corrected',
  purchaseAct: 'Correct the purchase…',
  purchaseTitle: 'Correct the purchase',
  purchaseNow: 'Recorded now',
  purchaseNowLine:
    'It stays in the history. This sends nothing to the buyer, and changes no plan or payment.',
  purchaseTo: 'The purchase the message is for',
  purchaseWhy: 'What the evidence shows',
  purchaseProofHelp:
    'Without evidence of which purchase the message is for, leave it as it is and ask the buyer.',
  purchaseJoins: (number: string) =>
    `Invoice ${number} already has a cancellation. The message joins it, and this case stays here as history.`,
  purchaseClosed: (number: string) =>
    `The cancellation of invoice ${number} is closed. Reopen it on new evidence first.`,
  purchaseLater:
    'The buyer wrote before this payment was taken, so it is a later charge and not the purchase they cancelled.',
  purchaseBefore:
    'The buyer wrote before this payment was taken, so it is a later charge and not the purchase they cancelled. Choose the purchase they had then, or check when it was sent.',
  purchaseBeforeHeld: (number: string) =>
    `A message already on the cancellation of invoice ${number} was sent before this payment was taken, so this payment is a later charge and not the purchase they cancelled. Choose the purchase they had then, or check when that message was sent.`,
  purchaseWrong:
    'The buyer wrote before this payment was taken, so it is a later charge and not the purchase they cancelled. Use Correct the purchase… on this case.',
  belongsBefore: (number: string) =>
    `The buyer wrote before invoice ${number} was paid, so this message cannot be for that cancellation. Check when it was sent.`,
  sentBeforeAll:
    'No payment listed here was taken by then. Check the date, the time and the zone. If they are right, the purchase is on another organisation.',
  purchaseHistory: 'Purchase corrected',
  purchaseSaved: (from: string, to: string) =>
    `Corrected the purchase from invoice ${from} to invoice ${to}.`,
  purchaseJoined: (number: string) => `Moved the message to the cancellation of invoice ${number}.`,
  movedLook: 'Moved',
  movedLine: (number: string) =>
    `Its message is on the cancellation of invoice ${number} now. This record stays as history, and nothing is owed on it.`,
  movedDates: (number: string) => `On the cancellation of invoice ${number}`,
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
  closeMistakeLine: (hasOthers: boolean) =>
    hasOthers
      ? 'Nobody asked for this cancellation. If it is for another purchase, use Correct the purchase… instead'
      : 'Nobody asked for this cancellation, or it belongs to another organisation',
  closeLastDay: 'Last day the buyer could cancel',
  closeLastDayHelp: 'The latest of the legal deadline and any later day the buyer was given.',
  closeLegal: 'Where Legal’s review is kept',
  closeReview: 'What the review says',
  closeReviewConfirms: 'It confirms the last day above for this purchase',
  closeReviewOpen: 'It leaves the last day open',
  closeReason: 'Reason',
  closeKept: 'Where the decision is kept',
  closeLine:
    'This sends nothing to the buyer, and changes no plan or payment. The case and its evidence stay here.',
  openAgain: 'The case is open again.',
  reopenLine:
    'Use this for verified evidence the case has no field for. The closure stays in the history. This sends nothing to the buyer, and changes no plan or payment.',
  reopenAct: 'Reopen on new evidence…',
  reopenTitle: 'Reopen on new evidence',
  reopenGo: 'Reopen',
  reopenWhy: 'What the evidence shows',
  matchAct: 'Match a Paddle refund…',
  matchTitle: 'Match a Paddle refund',
  matchLine: 'This ties a refund to the case. It asks Paddle for nothing.',
  matchOpens: 'The case was closed as a mistake, so a refund that is for it opens it again.',
  which: 'Refund',
  whichOther: 'Not listed here, Paddle handled it directly',
  outcome: 'What Paddle did',
  outcomeRefunded: 'Refunded it',
  outcomeDeclined: 'Declined it',
  unmatchedRefund: 'Not matched to this case',
  closeUnmatched: (words: string) =>
    `This payment has a refund not matched to this case: ${words}. It does not stop this closing. If it is for this case, match it first.`,
  payment: 'Payment',
  adjustmentHelp: 'On the refund in Paddle’s dashboard.',
  amount: 'Amount of the refund',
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

export function messageWords(one: Message): string {
  const passed =
    one.handoff.kind === 'passed'
      ? ` · ${CANCELLATION_WORDS.handoff} ${atLine(one.handoff.at)}`
      : '';

  return `Sent to ${ORIGIN_NAMES[one.origin]} · ${sentWords(one.sent)} · ${CANCELLATION_WORDS.got[one.origin]} ${atLine(one.received)}${passed} · ${one.keptAt}`;
}

export function sentBeforeWords(one: Message, before: SentBefore): string {
  const proof = before.proof == null ? '' : ` · ${CANCELLATION_WORDS.sentShown}: ${before.proof}`;

  return `${one.keptAt}: was ${sentWords(before.sent)}${proof} · ${before.why} · ${before.agent}, ${atLine(before.at)}`;
}

export function purchaseBeforeWords(
  before: PurchaseBefore,
  one: Cancellation,
  payments: readonly Payment[],
  purchases: readonly Purchase[],
): string {
  const payment = payments.find((each) => each.invoice.id === before.invoiceId);
  const isOnCase = casePayments(one, payments, purchases).some(
    (each) => each.invoice.id === before.invoiceId,
  );
  const { kept, proof } = before;

  return [
    `Was invoice ${numberOf(before.invoiceId, purchases)}, first sent ${sentWords(before.sent)}`,
    isOnCase ? null : 'It was charged before the first message, so it is not a later charge here',
    kept == null || payment == null
      ? null
      : `${CANCELLATION_WORDS.keptBack} then: ${cash(kept.cents, payment.currency)}, ${kept.evidence}`,
    proof == null ? null : `${CANCELLATION_WORDS.proofOn}: ${proof.information}; ${proof.request}`,
    before.separate == null ? null : `${CANCELLATION_WORDS.separateShown}: ${before.separate}`,
    before.why,
    before.evidence,
    `${before.agent}, ${atLine(before.at)}`,
  ]
    .filter((part) => part != null)
    .join(' · ');
}

export function reopeningWords(one: Reopening): string {
  return `Open again: ${one.why} · ${one.keptAt} · ${one.by}, ${atLine(one.at)}`;
}

export function closureWords(one: Closure): string {
  return `${closingName(one.what)} · ${closureDetails(one)}`;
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
  country: 'GB',
  orgZoneAtPurchase: 'Europe/London',
  renewal: false,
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
  sentBefore: [],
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
  separate: null,
  purchaseBefore: [],
  repeats: [],
  followUps: [],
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

const LATE_CLOSURE: Closure = {
  what: 'late',
  lastDay: '2026-11-25',
  legal: null,
  reason: 'Sent 15 days after the last day',
  keptAt: 'Support ticket 4311',
  at: '2026-12-11T09:40:00Z',
  agent: AGENT,
  reopened: null,
};

const MISDATED: Cancellation = {
  ...FROM_PADDLE,
  sent: { date: '2026-12-10', time: '', zone: 'Europe/London' },
  sentProof: 'Paddle email, ticket 4309',
  received: '2026-12-10T15:10:00Z',
  acknowledged: null,
  ended: null,
  closures: [LATE_CLOSURE],
};

const ON_RENEWAL: Cancellation = {
  ...BASE,
  invoiceId: RENEWAL,
  sent: { date: '2026-12-10', time: '18:20', zone: 'Europe/London' },
  keptAt: 'Support ticket 4316',
  received: '2026-12-10T18:21:00Z',
  handoff: { kind: 'passed', at: '2026-12-10T18:40:00Z' },
  acknowledged: {
    by: 'paddle',
    at: '2026-12-10T19:05:00Z',
    channel: 'email',
    states: '2026-12-10',
  },
  ended: '2026-12-11T09:15:00Z',
};

const MISFILED: Cancellation = {
  ...ON_RENEWAL,
  id: 'k2',
  acknowledged: null,
  ended: null,
  closures: [
    {
      what: 'mistake',
      lastDay: null,
      legal: null,
      reason: 'The message was about the November purchase',
      keptAt: 'Support ticket 4316',
      at: '2026-12-11T09:50:00Z',
      agent: OTHER_AGENT,
      reopened: null,
    },
  ],
};

const ENDED: Cancellation = { ...BASE, ended: '2026-12-11T09:15:00Z' };

const LINK = 'Buyer’s reply, ticket 4330';

const MONTHLY_RENEWED: readonly SupportCancellationState[] = [
  'cancelPaddleCharge',
  'cancelLater',
  'cancelMoved',
  'cancelJoined',
  'cancelSentBefore',
  'cancelPurchaseCorrect',
  'cancelNewLater',
  'cancelNewUnsure',
  'cancelNewSeparateRefused',
  'cancelNewEarlier',
  'cancelNewBefore',
];

const YEARLY_RENEWED: readonly SupportCancellationState[] = ['cancelSeparate', 'cancelNewSeparate'];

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
  'cancelCloseNoNotice',
  'cancelCloseNoReview',
  'cancelCloseReviewOpen',
  'cancelCloseReviewed',
  'cancelClosed',
  'cancelReopen',
  'cancelReopenInvalid',
  'cancelReopened',
  'cancelReopenedInTime',
  'cancelReopenedNotice',
  'cancelReopenedNoNotice',
  'cancelReopenedSent',
  'cancelSentCorrect',
];

const IN_CANADA: readonly SupportCancellationState[] = [
  'cancelCloseNoNotice',
  'cancelCloseNoReview',
  'cancelCloseReviewOpen',
  'cancelCloseReviewed',
  'cancelReopenedNoNotice',
];

export function cancellationSampleFor(state: SupportCancellationState): Sample {
  const yearly: Purchase = { ...SOLO_PURCHASE, interval: 'year', to: '2027-11-28' };
  const longAgo: Purchase = {
    ...yearly,
    from: '2026-11-11',
    to: '2027-11-11',
    startsAt: '2026-11-11T10:13:00Z',
    paidAt: '2026-11-11T10:14:00Z',
    country: IN_CANADA.includes(state) ? 'CA' : 'GB',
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
      renewal: true,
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
  const renewedYearly = renewed.map((purchase): Purchase => {
    const isRenewal = purchase.invoiceId === RENEWAL;

    return {
      ...purchase,
      interval: 'year',
      ...(isRenewal
        ? { to: '2027-12-10' }
        : {
            number: '2025-12-0188',
            from: '2025-12-10',
            startsAt: '2025-12-10T10:13:00Z',
            paidAt: '2025-12-10T10:14:00Z',
          }),
    };
  });
  const isLate = LATE_REQUESTS.includes(state);
  const isYearly = YEARLY_RENEWED.includes(state);
  const purchases =
    state === 'cancelAwaiting'
      ? [yearly]
      : isLate
        ? [longAgo]
        : isYearly
          ? renewedYearly
          : MONTHLY_RENEWED.includes(state)
            ? renewed
            : [SOLO_PURCHASE];
  const total = state === 'cancelAwaiting' || isLate || isYearly ? 390 : 39;
  const cases = casesFor(state, purchases);
  const solo = soloBilling(purchases, total);
  const ended = cases.find((one) => one.ended != null)?.ended;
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

function casesFor(
  state: SupportCancellationState,
  purchases: readonly Purchase[],
): readonly Cancellation[] {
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
    case 'cancelCloseUnrelated':
    case 'cancelCloseNoNotice':
    case 'cancelCloseNoReview':
    case 'cancelCloseReviewOpen':
    case 'cancelCloseReviewed':
      return [{ ...BASE, acknowledged: null, ended: null }];
    case 'cancelSentCorrect':
      return [MISDATED];
    case 'cancelSentBefore':
      return [
        {
          ...withSent(
            ON_RENEWAL,
            0,
            { date: '2026-12-09', time: '16:05', zone: 'Europe/London' },
            'Buyer’s email header, ticket 4330',
            '10 Dec was the day Support read it',
          ),
          acknowledged: {
            by: 'paddle',
            at: '2026-12-11T09:20:00Z',
            channel: 'email',
            states: '2026-12-09',
          },
        },
      ];
    case 'cancelReopenedSent':
      return [
        withSent(
          MISDATED,
          0,
          { date: '2026-11-20', time: '16:25', zone: 'Europe/London' },
          'Paddle email, ticket 4333',
          '10 Dec was the day Paddle told Soirely',
        ),
      ];
    case 'cancelClosed':
    case 'cancelReopen':
    case 'cancelReopenInvalid':
    case 'cancelReopened':
    case 'cancelReopenedInTime':
    case 'cancelReopenedNotice':
    case 'cancelReopenedNoNotice':
      return [
        {
          ...BASE,
          acknowledged: null,
          ended: null,
          closures: [
            {
              ...LATE_CLOSURE,
              legal: IN_CANADA.includes(state) ? 'Legal review, ticket 4331' : null,
              reopened:
                state === 'cancelReopened'
                  ? {
                      why: 'Legal corrected its review: the request was in time',
                      keptAt: 'Legal review, ticket 4331',
                      at: '2026-12-11T10:05:00Z',
                      by: AGENT,
                    }
                  : null,
            },
          ],
        },
      ];
    case 'cancelClosedMistake':
    case 'cancelReopenedEnded':
    case 'cancelReopenedDeclined':
    case 'cancelReopenedRefunded':
      return [
        {
          ...BASE,
          acknowledged: null,
          ended: state === 'cancelReopenedEnded' ? BASE.ended : null,
          closures: [
            {
              what: 'mistake',
              lastDay: null,
              legal: null,
              reason: 'The buyer asked how to cancel and did not cancel',
              keptAt: 'Support ticket 4311',
              at: '2026-12-10T09:20:00Z',
              agent: OTHER_AGENT,
              reopened: null,
            },
          ],
        },
      ];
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
    case 'cancelNewLater':
    case 'cancelNewUnsure':
    case 'cancelNewSeparate':
    case 'cancelNewSeparateRefused':
      return [ENDED];
    case 'cancelSeparate':
      return [
        {
          ...ON_RENEWAL,
          id: 'k2',
          sent: { date: '2026-12-11', time: '07:55', zone: 'Europe/London' },
          received: '2026-12-11T07:56:00Z',
          handoff: { kind: 'passed', at: '2026-12-11T08:20:00Z' },
          acknowledged: null,
          ended: null,
          separate: 'Reply to the renewal notice, ticket 4319',
        },
        ENDED,
      ];
    case 'cancelNewEarlier':
      return [ON_RENEWAL];
    case 'cancelMoved':
      return [
        movedBy(
          ON_RENEWAL,
          messageFrom(EARLIER_FORM),
          PURCHASE,
          numberOf(PURCHASE, purchases),
          LINK,
        ),
      ];
    case 'cancelPurchaseCorrect':
      return [MISFILED, ENDED];
    case 'cancelJoined':
      return withCorrectedPurchase(
        [MISFILED, ENDED],
        MISFILED,
        PURCHASE,
        purchases,
        'The message names the November invoice',
        LINK,
      );
    case 'cancelRepeat':
      return [
        {
          ...BASE,
          repeats: [
            {
              origin: 'soirely',
              sent: { date: '2026-12-11', time: '07:55', zone: 'Europe/London' },
              sentProof: null,
              sentBefore: [],
              keptAt: 'Support ticket 4316',
              received: '2026-12-11T07:56:00Z',
              handoff: { kind: 'waiting' },
            },
            {
              origin: 'paddle',
              sent: null,
              sentProof: null,
              sentBefore: [],
              keptAt: 'Paddle email, ticket 4318',
              received: '2026-12-11T08:30:00Z',
              handoff: { kind: 'direct' },
            },
          ],
        },
      ];
    default:
      return [];
  }
}

function paymentAt(state: SupportCancellationState, payment: Payment): Payment {
  if (payment.invoice.id !== PURCHASE)
    return ['cancelNewEarlier', 'cancelMoved', 'cancelSentBefore'].includes(state)
      ? answered(payment, 'refunded', {
          cents: payment.taken,
          forCase: BASE.id,
          at: '2026-12-11T09:30:00Z',
        })
      : payment;
  const its = { forCase: BASE.id, at: '2026-12-11T09:30:00Z' };
  const without = (kept: number) =>
    answered(payment, 'refunded', { ...its, cents: payment.taken - kept });
  switch (state) {
    case 'cancelPaddle':
    case 'cancelPaddleCharge':
    case 'cancelPaddleSettled':
    case 'cancelSettled':
    case 'cancelLater':
    case 'cancelSeparate':
    case 'cancelJoined':
    case 'cancelPurchaseCorrect':
    case 'cancelNewLater':
    case 'cancelNewUnsure':
    case 'cancelNewSeparate':
    case 'cancelNewSeparateRefused':
      return without(0);
    case 'cancelReopenedRefunded':
      return without(1900);
    case 'cancelKept':
    case 'cancelCoveredNoProof':
      return without(1430);
    case 'cancelCovered':
      return without(1600);
    case 'cancelCoveredLess':
      return without(1000);
    case 'cancelPending':
    case 'cancelRepeat':
      return { ...payment, open: { look: 'requested', cents: payment.taken, forCase: BASE.id } };
    case 'cancelAwaiting':
      return { ...payment, open: { look: 'awaiting', cents: payment.taken, forCase: BASE.id } };
    case 'cancelCloseRefused':
    case 'cancelDeclined':
    case 'cancelReopenedDeclined':
      return answered(payment, 'declined', { ...its, cents: payment.taken });
    case 'cancelCloseUnrelated':
      return answered(payment, 'refunded', { cents: 1000, at: '2026-12-02T14:10:00Z' });
    default:
      return payment;
  }
}

function evidenceFor(state: SupportCancellationState): Sample['evidence'] {
  if (YEARLY_RENEWED.includes(state))
    return { [PURCHASE]: [{ ...LATE_ENTRY, kind: 'missing', on: null }] };
  if (state !== 'cancelPaddleCharge' && MONTHLY_RENEWED.includes(state))
    return { [PURCHASE]: [LATE_ENTRY] };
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
  const inWindow = { ...onTime, dated: '2026-11-11' };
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
          agent: AGENT,
        },
        inWindow,
      ],
    };
  if (state === 'cancelReopenedNotice' || state === 'cancelReopenedNoNotice')
    return {
      [PURCHASE]: [
        {
          ...LATE_ENTRY,
          id: 'e2',
          kind: 'notProven',
          on: null,
          source: 'Paddle email, ticket 4332',
          dated: '2026-12-11',
          at: '2026-12-11T10:05:00Z',
          agent: AGENT,
          corrects: { id: 'e1', why: 'Paddle’s email was about another transaction' },
        },
        inWindow,
      ],
    };
  if (state === 'cancelCloseInvalid' || state === 'cancelCloseNoNotice') return {};
  if (LATE_REQUESTS.includes(state)) return { [PURCHASE]: [inWindow] };
  if (state === 'cancelSettled' || state === 'cancelNoticeCorrect') return { [PURCHASE]: [onTime] };

  return {};
}

export type Asking =
  | 'new'
  | 'sent'
  | 'purchase'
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

const LATER_FORM: Form = {
  ...FILLED_NEW,
  purchase: RENEWAL,
  date: '2026-12-11',
  time: '08:05',
  gotDate: '2026-12-11',
  gotTime: '08:06',
  keptAt: 'Support ticket 4316',
};

const EARLIER_FORM: Form = {
  ...FILLED_NEW,
  date: '2026-12-09',
  time: '16:05',
  gotDate: '2026-12-09',
  gotTime: '16:06',
  keptAt: 'Support ticket 4298',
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
    case 'cancelNewLater':
      return LATER_FORM;
    case 'cancelNewUnsure':
      return { ...LATER_FORM, belongs: UNSURE };
    case 'cancelNewSeparateRefused':
      return { ...LATER_FORM, belongs: SEPARATE };
    case 'cancelNewSeparate':
      return {
        ...LATER_FORM,
        belongs: SEPARATE,
        separate: 'Reply to the renewal notice, ticket 4319',
      };
    case 'cancelNewEarlier':
      return { ...EARLIER_FORM, belongs: ON_RENEWAL.id, link: LINK };
    case 'cancelNewBefore':
      return { ...EARLIER_FORM, purchase: RENEWAL };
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

const LATE_FORM: Form = {
  what: 'late',
  lastDay: '2026-11-25',
  reason: 'Sent after the last day',
  keptAt: 'Support ticket 4311',
};

export function closeFormAt(state: SupportCancellationState | null): Form | null {
  switch (state) {
    case 'cancelClose':
      return {};
    case 'cancelCloseInvalid':
      return { what: 'late', reason: 'Sent after the last day', keptAt: 'Support ticket 4311' };
    case 'cancelCloseNoReview':
      return LATE_FORM;
    case 'cancelCloseReviewOpen':
      return { ...LATE_FORM, legal: 'Legal review, ticket 4331', review: 'open' };
    case 'cancelCloseNoNotice':
    case 'cancelCloseReviewed':
      return { ...LATE_FORM, legal: 'Legal review, ticket 4331', review: 'confirms' };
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
  if (state === 'cancelReopen') return {};
  if (state === 'cancelReopenInvalid')
    return { why: 'Legal corrected its review: the request was in time' };

  return null;
}

export function openingAt(
  state: SupportCancellationState | null,
): { what: Asking; form: Form } | null {
  if (state === 'cancelSentCorrect') return { what: 'sent', form: {} };
  if (state === 'cancelPurchaseCorrect') return { what: 'purchase', form: {} };
  const fresh = newFormAt(state);
  if (fresh != null) return { what: 'new', form: fresh };
  const close = closeFormAt(state);
  if (close != null) return { what: 'close', form: close };
  const again = reopenFormAt(state);

  return again == null ? null : { what: 'reopen', form: again };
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
  cancelSeparate:
    'A separate cancellation of a yearly renewal: it shows the balance by the earlier date, and the first case waits for it',
  cancelMoved:
    'Open again: an earlier message moved the case to the November purchase, with the renewal as a later charge',
  cancelJoined:
    'A message recorded on the wrong purchase, moved to the right cancellation, with its first record kept',
  cancelSettled: 'Settled: ended, acknowledged and refunded',
  cancelClose: 'Close without a refund, blank, on a request sent after the last day',
  cancelCloseInvalid: 'Refused as late, not saved: the last day and Legal’s review are missing',
  cancelCloseRefused: 'Recorded by mistake, not saved: Paddle ended the plan and a refund is owed',
  cancelCloseUnrelated:
    'Recorded by mistake, allowed: the £10 refund on this payment is not for the case',
  cancelCloseNoNotice:
    'Refused as late, not saved: bought outside the UK, EU and EEA, and nothing proves the notice arrived',
  cancelCloseNoReview:
    'Refused as late, not saved: bought in Canada, the notice came on time, and Legal’s review is missing',
  cancelCloseReviewOpen:
    'Refused as late, not saved: bought in Canada, and Legal’s review leaves the last day open',
  cancelCloseReviewed:
    'Refused as late, allowed: bought in Canada, and Legal’s review confirms the last day',
  cancelClosed: 'Closed without a refund: refused as late, with the decision kept',
  cancelClosedMistake:
    'Closed without a refund: recorded by mistake. Match a refund, or end the plan, to open it again',
  cancelReopen: 'Reopen on new evidence, blank',
  cancelReopenInvalid: 'Reopen refused: where the evidence is kept is missing, and it stays closed',
  cancelReopened: 'Reopened by Support on new evidence, with the closure in the history',
  cancelReopenedInTime: 'Opened again by itself: a later last day shows the request was in time',
  cancelReopenedNotice:
    'Opened again by itself: nothing proves the notice arrived now, so the longest limit applies',
  cancelReopenedNoNotice:
    'Opened again by itself, outside the UK, EU and EEA: the only proof of the notice was withdrawn',
  cancelReopenedSent: 'Opened again by itself: the corrected sending date was in time',
  cancelReopenedEnded: 'Closed as a mistake, opened again by itself: Paddle ended the plan',
  cancelReopenedDeclined: 'Closed as a mistake, opened again by itself: Paddle declined a refund',
  cancelReopenedRefunded: 'Closed as a mistake, opened again by itself: Paddle refunded part of it',
  cancelSentCorrect: 'Correct when it was sent, blank, on a request refused as late',
  cancelSentBefore:
    'Open again: the corrected sending time is before this payment, so the purchase has to be corrected too',
  cancelPurchaseCorrect:
    'Correct the purchase, blank, on a case closed as a mistake because its message was for another one',
  cancelNew: 'Record a cancellation, blank',
  cancelNewPaddle: 'Record one sent to Paddle, with the sending date not known yet',
  cancelNewLater:
    'Record a message about a renewal that is already a later charge on a case: Support chooses which cancellation it is for',
  cancelNewUnsure:
    'Record refused: Support cannot tell which cancellation the message is for, and sees what is missing',
  cancelNewSeparate:
    'Record a separate cancellation of a yearly renewal in the UK, with its own evidence',
  cancelNewSeparateRefused:
    'A separate cancellation refused: a monthly renewal has no time to cancel of its own',
  cancelNewEarlier:
    'Record the first message after its repeat: the settled case moves to the earlier purchase',
  cancelNewBefore:
    'Record refused: the buyer wrote the day before the payment chosen, so it is a later charge',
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
