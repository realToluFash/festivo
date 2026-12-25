type Origin = 'soirely' | 'paddle';

export interface CancellationSent {
  date: string;
  /** Empty when only the day is known. */
  time: string;
  zone: string;
}

export interface CancellationSaid {
  code: string;
  params: Record<string, unknown>;
}

export interface CancellationMessage {
  origin: Origin;
  sent: CancellationSent | null;
  sentProof: string | null;
  sentBefore: {
    sent: CancellationSent;
    proof: string | null;
    why: string;
    at: string;
    by: string;
  }[];
  keptAt: string;
  received: string;
  handoff: {
    kind: 'waiting' | 'passed' | 'failed' | 'direct';
    at: string | null;
    why: string | null;
  };
}

export type CancellationLook =
  'none' | 'partly' | 'awaiting' | 'requested' | 'declined' | 'unmade' | 'refunded';

/** A refund on one of the case's payments that is not matched to it; `at` is null while Paddle has not answered. */
export interface CancellationUnmatched {
  key: string;
  invoiceId: string;
  number: string;
  look: CancellationLook;
  cents: number;
  currency: string;
  at: string | null;
}

export interface CancellationPayment {
  invoiceId: string;
  number: string;
  issued: string;
  currency: string;
  taken: number;
  refunded: number;
  underWay: { look: CancellationLook; cents: number } | null;
  its: { look: CancellationLook; asked: number; refunded: number };
  isLeft: boolean;
  isShownHere: boolean;
  adjustments: { id: string; declined: boolean }[];
  unmatched: CancellationUnmatched[];
}

export interface CancellationClosure {
  what: 'late' | 'mistake' | 'moved';
  lastDay: string | null;
  legal: string | null;
  reason: string;
  keptAt: string;
  at: string;
  by: string;
  reopened: {
    why: CancellationSaid;
    keptAt: CancellationSaid;
    at: string;
    by: string | null;
  } | null;
}

export type CancellationAct =
  | 'sent'
  | 'purchase'
  | 'handoff'
  | 'acknowledged'
  | 'kept'
  | 'proof'
  | 'follow'
  | 'match'
  | 'close'
  | 'reopen';

export interface NoticeReads {
  code: 'reported' | 'late' | 'unknown' | 'longest' | 'onTime';
  late: string | null;
  given: string | null;
}

export interface CancellationPurchase {
  invoiceId: string;
  number: string;
  plan: 'solo' | 'agency';
  interval: 'month' | 'year';
  from: string;
  paid: number;
  currency: string;
}

export interface SupportCancellation {
  id: string;
  invoiceId: string;
  number: string;
  plan: 'solo' | 'agency';
  interval: 'month' | 'year';
  transaction: string;
  subscription: string | null;
  standing: 'open' | 'settled' | 'closed' | 'moved';
  /** The invoice whose cancellation holds its message now. */
  movedTo: string | null;
  left: (CancellationSaid & { key: string })[];
  effective: string | null;
  due: { on: string | null; from: string | null; overdue: boolean; refunding: boolean };
  /** The first is the one on the case; the rest are repeats. */
  messages: [CancellationMessage, ...CancellationMessage[]];
  separate: string | null;
  notice: NoticeReads;
  acknowledged: {
    by: Origin;
    at: string;
    channel: 'email' | 'page' | 'letter';
    states: string;
  } | null;
  ended: string | null;
  kept: { cents: number; evidence: string; now: number } | null;
  /** Null once closed. */
  share: { cents: number; code: string; full: number; of: number } | null;
  proof: { information: string; request: string } | null;
  refund: CancellationPayment & { owed: number };
  later: CancellationPayment[];
  purchaseBefore: {
    invoiceId: string;
    number: string;
    currency: string | null;
    onCase: boolean;
    sent: CancellationSent | null;
    kept: { cents: number; evidence: string } | null;
    proof: { information: string; request: string } | null;
    separate: string | null;
    why: CancellationSaid;
    evidence: string;
    at: string;
    by: string;
  }[];
  followUps: { at: string; by: string; did: 'paddle' | 'legal' | 'buyer'; keptAt: string }[];
  closures: CancellationClosure[];
  acts: CancellationAct[];
  /** `reviewedIn` is the purchase's country when Legal reviews every refusal there. */
  closing: { legal: boolean; reviewedIn: string | null; unmatched: CancellationUnmatched[] };
  matching: {
    listed: CancellationUnmatched[];
    direct: {
      invoiceId: string;
      number: string;
      issued: string;
      left: number;
      currency: string;
    }[];
  };
}

export interface SupportCancellations {
  purchases: CancellationPurchase[];
  cases: SupportCancellation[];
}

export interface CancellationQuestion {
  choices: {
    id: string;
    number: string;
    sent: CancellationSent | null;
    closed: boolean;
    how: 'charge' | 'own' | 'moves' | 'later';
    first: boolean;
  }[];
  separate: 'offered' | 'refused' | 'no';
  number: string;
  interval: 'month' | 'year';
  where: 'uk' | 'other';
}

export type NoticeEvidenceKind =
  | 'on_time'
  | 'late'
  | 'late_unknown'
  | 'missing'
  | 'later_given'
  | 'later_reported'
  | 'not_proven'
  | 'no_later';

export interface NoticeEvidenceEntry {
  id: string;
  kind: NoticeEvidenceKind;
  on: string | null;
  source: string;
  dated: string;
  at: string;
  by: string;
  corrects: string | null;
  wrong: string | null;
  superseded: boolean;
  corrections: NoticeEvidenceKind[];
}

export interface SupportNotice {
  reads: NoticeReads;
  entries: NoticeEvidenceEntry[];
  kinds: NoticeEvidenceKind[];
}

/** A form's fields as typed; the API's 422 names each field it refuses. */
export type CancellationForm = Readonly<Record<string, string>>;

function bodyOf(raw: unknown): Record<string, unknown> {
  return typeof raw === 'object' && raw != null ? (raw as Record<string, unknown>) : {};
}

export function asSupportCancellations(raw: unknown): SupportCancellations {
  const { purchases, cases } = bodyOf(raw);
  if (!Array.isArray(purchases) || !Array.isArray(cases))
    throw new Error('The cancellations came back in a shape this client does not know.');

  return {
    purchases: purchases as CancellationPurchase[],
    cases: cases as SupportCancellation[],
  };
}

export function asCancellationQuestion(raw: unknown): CancellationQuestion | null {
  const { question } = bodyOf(raw);

  return Array.isArray(bodyOf(question).choices) ? (question as CancellationQuestion) : null;
}

export function asCancellationTold(raw: unknown): CancellationSaid[] {
  const { told } = bodyOf(raw);

  return Array.isArray(told) ? (told as CancellationSaid[]) : [];
}

/** Null for a payment that is no Solo or Agency purchase. */
export function asSupportNotice(raw: unknown): SupportNotice | null {
  const { reads, entries, kinds } = bodyOf(raw);

  return reads != null && Array.isArray(entries) && Array.isArray(kinds)
    ? (raw as SupportNotice)
    : null;
}
