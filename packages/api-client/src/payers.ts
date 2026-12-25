import { VENDOR_CATEGORIES, type VendorCategory } from './vendors.ts';

/** Both ends of a range, as decimal strings in the event's currency: settled, and if all come. */
export interface PayerPair {
  confirmed: string;
  potential: string;
}

/** How a payer's part of one cost was agreed (sc-91): all of it, a percentage, a fixed amount, or what is left after the fixed amounts. */
export type CoverHow =
  | { mode: 'one' }
  | { mode: 'percent'; percent: string }
  | { mode: 'fixed'; amount: string }
  | { mode: 'rest'; after: { payerId: string; amount: string }[] };

export interface PayerCover {
  lineId: string;
  label: string;
  notPriced: boolean;
  /** Staff pay since erased (sc-206777): whose it was to pay stays, and nothing of how much. */
  erased?: boolean;
  part: PayerPair | null;
  how: CoverHow | null;
}

/** A payer's link as Send reads it (sc-1300): never sent, a live link not yet opened or opened, or every link revoked or ended. */
export interface PayerSending {
  state: 'never' | 'sent' | 'opened' | 'ended';
  opens: number;
  lastOpenedAt: string | null;
  passphrase: boolean;
}

/** `paid` and `stillToCome` are null when nothing can be paid on the event (sc-91, "Paid, and still to come"). `sending` is null for anyone who may not send a link (sc-1300). */
export interface Payer {
  id: string;
  name: string;
  note: string | null;
  /** Null when all they covered was staff pay since erased. */
  share: PayerPair | null;
  /** Named on erased staff pay: their figures leave it out, and they cannot be removed. */
  staffPayExcluded?: boolean;
  notPriced: number;
  paid: string | null;
  stillToCome: PayerPair | null;
  covers: PayerCover[];
  sending: PayerSending | null;
}

/** A cost's choice of who pays; a percentage is a decimal string with two places ("33.33"). */
export type PayerSplit =
  | { mode: 'one'; payerId: string }
  | { mode: 'percent'; shares: { payerId: string; percent: string }[] }
  | { mode: 'fixed'; amounts: { payerId: string; amount: string }[]; restId: string };

export interface PayerLine {
  id: string;
  label: string;
  category: VendorCategory;
  erased?: boolean;
  payerIds?: string[];
  cost: PayerPair | null;
  notPriced: boolean;
  flagged: boolean;
  split: PayerSplit | null;
}

/** Who is paying (sc-91), worked out on the server on every read. */
export interface EventPayers {
  currency: string;
  paidShown: boolean;
  staffPayExcluded?: boolean;
  total: PayerPair | null;
  hasPayer: PayerPair | null;
  noPayer: PayerPair & { costs: number; paid: string };
  next: { id: string; label: string } | null;
  payers: Payer[];
  lines: PayerLine[];
}

export interface PayerTyped {
  name: string;
  note: string | null;
}

/** Saving a choice: null leaves the costs with no payer. A field left unchosen goes as null, so the server names it. */
export type SplitTyped =
  | { mode: 'one'; payerId: string | null }
  | { mode: 'percent'; shares: { payerId: string; percent: string }[] }
  | { mode: 'fixed'; amounts: { payerId: string; amount: string }[]; restId: string | null };

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value != null ? (value as Record<string, unknown>) : {};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const whole = (value: unknown): number =>
  typeof value === 'number' && Number.isInteger(value) ? value : 0;

function asPair(value: unknown): PayerPair {
  const one = record(value);

  return { confirmed: text(one.confirmed) || '0', potential: text(one.potential) || '0' };
}

const pairOrNull = (value: unknown): PayerPair | null => (value == null ? null : asPair(value));

function asHow(value: unknown): CoverHow {
  const one = record(value);

  if (one.mode === 'percent') return { mode: 'percent', percent: text(one.percent) };
  if (one.mode === 'fixed') return { mode: 'fixed', amount: text(one.amount) };
  if (one.mode === 'rest')
    return {
      mode: 'rest',
      after: list(one.after).map((each) => {
        const part = record(each);

        return { payerId: text(part.payerId), amount: text(part.amount) };
      }),
    };

  return { mode: 'one' };
}

function asCover(value: unknown): PayerCover {
  const one = record(value);

  return {
    lineId: text(one.lineId),
    label: text(one.label),
    notPriced: one.notPriced === true,
    erased: one.erased === true,
    part: pairOrNull(one.part),
    how: one.erased === true ? null : asHow(one.how),
  };
}

const SENDING_STATES = ['never', 'sent', 'opened', 'ended'] as const;

function asSending(value: unknown): PayerSending | null {
  const one = record(value);
  const state = SENDING_STATES.find((each) => each === one.state);
  if (state == null) return null;

  return {
    state,
    opens: whole(one.opens),
    lastOpenedAt: typeof one.lastOpenedAt === 'string' ? one.lastOpenedAt : null,
    passphrase: one.passphrase === true,
  };
}

export function asPayer(value: unknown): Payer {
  const one = record(value);

  return {
    id: text(one.id),
    name: text(one.name),
    note: typeof one.note === 'string' && one.note !== '' ? one.note : null,
    share: pairOrNull(one.share),
    staffPayExcluded: one.staffPayExcluded === true,
    notPriced: whole(one.notPriced),
    paid: typeof one.paid === 'string' ? one.paid : null,
    stillToCome: pairOrNull(one.stillToCome),
    covers: list(one.covers).map(asCover),
    sending: asSending(one.sending),
  };
}

function asSplit(value: unknown): PayerSplit | null {
  const one = record(value);

  if (one.mode === 'one') return { mode: 'one', payerId: text(one.payerId) };
  if (one.mode === 'percent')
    return {
      mode: 'percent',
      shares: list(one.shares).map((each) => {
        const part = record(each);

        return { payerId: text(part.payerId), percent: text(part.percent) };
      }),
    };
  if (one.mode === 'fixed')
    return {
      mode: 'fixed',
      amounts: list(one.amounts).map((each) => {
        const part = record(each);

        return { payerId: text(part.payerId), amount: text(part.amount) };
      }),
      restId: text(one.restId),
    };

  return null;
}

function asLine(value: unknown): PayerLine | null {
  const one = record(value);
  const category = VENDOR_CATEGORIES.find((each) => each === one.category);
  if (typeof one.id !== 'string' || category == null) return null;

  return {
    id: one.id,
    label: text(one.label),
    category,
    erased: one.erased === true,
    payerIds: list(one.payerIds).filter((id): id is string => typeof id === 'string'),
    cost: pairOrNull(one.cost),
    notPriced: one.notPriced === true,
    flagged: one.flagged === true,
    split: asSplit(one.split),
  };
}

export function asEventPayers(value: unknown): EventPayers {
  const body = record(value);
  const none = record(body.noPayer);
  const next = record(body.next);

  return {
    currency: text(body.currency),
    paidShown: body.paidShown === true,
    staffPayExcluded: body.staffPayExcluded === true,
    total: pairOrNull(body.total),
    hasPayer: pairOrNull(body.hasPayer),
    noPayer: { ...asPair(none), costs: whole(none.costs), paid: text(none.paid) || '0' },
    next: typeof next.id === 'string' ? { id: next.id, label: text(next.label) } : null,
    payers: list(body.payers).map(asPayer),
    lines: list(body.lines)
      .map(asLine)
      .filter((line): line is PayerLine => line != null),
  };
}
