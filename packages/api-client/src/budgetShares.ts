import type { EventCover } from './client.ts';
import { VENDOR_CATEGORIES, type VendorCategory } from './vendors.ts';

export type ShareScope = 'whole' | 'category' | 'payer';

export const SHARE_SCOPES: readonly ShareScope[] = ['whole', 'category', 'payer'];

/** sc-94 (NIST SP 800-63B §5.1.1.2): a chosen passphrase is 8 to 64 characters, counted as code points. */
export const SHARE_PASSPHRASE_FEWEST = 8;
export const SHARE_PASSPHRASE_MOST = 64;

/** One of an event's share links as its organiser reads it. `payer` is null once the payer is erased; `live` is false once revoked, past `endsOn` in the event's time zone, or while its payer is removed. */
export interface ShareLink {
  id: string;
  scope: ShareScope;
  category: VendorCategory | null;
  payer: { id: string; name: string } | null;
  endsOn: string | null;
  passphrase: boolean;
  opens: number;
  lastOpenedAt: string | null;
  createdBy: string;
  createdAt: string;
  revokedAt: string | null;
  live: boolean;
}

export interface ShareLinks {
  timeZone: string;
  today: string;
  categories: VendorCategory[];
  payers: { id: string; name: string }[];
  links: ShareLink[];
}

export interface ShareLinkTyped {
  scope: ShareScope;
  category: VendorCategory | null;
  payerId: string | null;
  endsOn: string | null;
  passphrase: string | null;
}

export interface ShareLinkMade {
  link: ShareLink;
  token: string;
}

/** Send to a payer (sc-1300): the payer's live link, or one just made when `made`. */
export interface PayerSent extends ShareLinkMade {
  url: string;
  made: boolean;
}

export interface SharePair {
  confirmed: string;
  potential: string;
}

export interface SharedLine {
  label: string;
  category: VendorCategory;
  basis: string;
  notPriced: boolean;
  /** Staff pay since erased (sc-206777): its cost is null, never 0. */
  erased?: boolean;
  cost: SharePair | null;
}

export type SharedCoverHow = 'one' | 'percent' | 'fixed' | 'rest';

export interface SharedCover {
  label: string;
  notPriced: boolean;
  erased?: boolean;
  part: SharePair | null;
  how: SharedCoverHow | null;
  percent: string | null;
}

export interface SharedPayments {
  recorded: boolean;
  paid: string;
  still: SharePair | null;
  next: { amount: string; vendor: string | null; dueOn: string } | null;
}

/** At client prices only (sc-92); `payments` is null once any line is charged at other than cost. */
export interface SharedBudget {
  scope: ShareScope;
  event: { id: string; name: string; timeZone: string; currency: string; cover: EventCover | null };
  sharedBy: string;
  updatedAt: string;
  heads: { coming: number; ifAllCome: number; stillToAnswer: number };
  days: number;
  total: SharePair | null;
  staffPayExcluded?: boolean;
  notPriced: number;
  perHead: { confirmed: string | null; potential: string | null } | null;
  category: VendorCategory | null;
  payer: string | null;
  lines: SharedLine[];
  covers: SharedCover[];
  payments: SharedPayments | null;
}

/** A passphrase is asked for first, and again after a wrong one; 404 is every link that opens nothing, 429 with Retry-After a locked one. */
export type ShareOpening =
  | { kind: 'passphrase'; eventName: string; wrong: boolean }
  | { kind: 'share'; share: SharedBudget };

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value != null ? (value as Record<string, unknown>) : {};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const whole = (value: unknown): number =>
  typeof value === 'number' && Number.isInteger(value) ? value : 0;

const categoryOf = (value: unknown): VendorCategory | null =>
  VENDOR_CATEGORIES.find((each) => each === value) ?? null;

const scopeOf = (value: unknown): ShareScope =>
  SHARE_SCOPES.find((each) => each === value) ?? 'whole';

const named = (value: unknown): { id: string; name: string } => {
  const one = record(value);

  return { id: text(one.id), name: text(one.name) };
};

function asPair(value: unknown): SharePair {
  const one = record(value);

  return { confirmed: text(one.confirmed) || '0', potential: text(one.potential) || '0' };
}

const pairOrNull = (value: unknown): SharePair | null => (value == null ? null : asPair(value));

export function asShareLink(value: unknown): ShareLink {
  const one = record(value);

  return {
    id: text(one.id),
    scope: scopeOf(one.scope),
    category: categoryOf(one.category),
    payer: one.payer == null ? null : named(one.payer),
    endsOn: textOrNull(one.endsOn),
    passphrase: one.passphrase === true,
    opens: whole(one.opens),
    lastOpenedAt: textOrNull(one.lastOpenedAt),
    createdBy: text(one.createdBy),
    createdAt: text(one.createdAt),
    revokedAt: textOrNull(one.revokedAt),
    live: one.live === true,
  };
}

export function asShareLinks(value: unknown): ShareLinks {
  const body = record(value);

  return {
    timeZone: text(body.timeZone),
    today: text(body.today),
    categories: list(body.categories)
      .map(categoryOf)
      .filter((one): one is VendorCategory => one != null),
    payers: list(body.payers).map(named),
    links: list(body.links).map(asShareLink),
  };
}

export function asShareLinkMade(value: unknown): ShareLinkMade {
  const body = record(value);

  return { link: asShareLink(body.link), token: text(body.token) };
}

export function asPayerSent(value: unknown): PayerSent {
  const body = record(value);

  return { ...asShareLinkMade(body), url: text(body.url), made: body.made === true };
}

function asLine(value: unknown): SharedLine | null {
  const one = record(value);
  const category = categoryOf(one.category);
  if (category == null) return null;

  return {
    label: text(one.label),
    category,
    basis: text(one.basis),
    notPriced: one.notPriced === true,
    erased: one.erased === true,
    cost: pairOrNull(one.cost),
  };
}

function asCover(value: unknown): SharedCover {
  const one = record(value);
  const how = (['one', 'percent', 'fixed', 'rest'] as const).find((each) => each === one.how);

  return {
    label: text(one.label),
    notPriced: one.notPriced === true,
    erased: one.erased === true,
    part: pairOrNull(one.part),
    how: one.erased === true ? null : (how ?? 'one'),
    percent: how === 'percent' ? textOrNull(one.percent) : null,
  };
}

function asPayments(value: unknown): SharedPayments | null {
  if (value == null) return null;
  const one = record(value);
  const next = record(one.next);

  return {
    recorded: one.recorded === true,
    paid: text(one.paid) || '0',
    still: pairOrNull(one.still),
    next:
      typeof next.amount === 'string' && typeof next.dueOn === 'string'
        ? { amount: next.amount, vendor: textOrNull(next.vendor), dueOn: next.dueOn }
        : null,
  };
}

export function asSharedBudget(
  value: unknown,
  coverOf: (raw: unknown) => EventCover | null = () => null,
): SharedBudget {
  const body = record(value);
  const event = record(body.event);
  const heads = record(body.heads);
  const perHead = body.perHead == null ? null : record(body.perHead);

  return {
    scope: scopeOf(body.scope),
    event: {
      id: text(event.id),
      name: text(event.name),
      timeZone: text(event.timeZone) || 'UTC',
      currency: text(event.currency),
      cover: coverOf(event.cover),
    },
    sharedBy: text(body.sharedBy),
    updatedAt: text(body.updatedAt),
    heads: {
      coming: whole(heads.coming),
      ifAllCome: whole(heads.ifAllCome),
      stillToAnswer: whole(heads.stillToAnswer),
    },
    days: whole(body.days),
    total: pairOrNull(body.total),
    staffPayExcluded: body.staffPayExcluded === true,
    notPriced: whole(body.notPriced),
    perHead:
      perHead == null
        ? null
        : { confirmed: textOrNull(perHead.confirmed), potential: textOrNull(perHead.potential) },
    category: categoryOf(body.category),
    payer: textOrNull(body.payer),
    lines: list(body.lines)
      .map(asLine)
      .filter((line): line is SharedLine => line != null),
    covers: list(body.covers).map(asCover),
    payments: asPayments(body.payments),
  };
}

export function asShareOpening(
  value: unknown,
  coverOf?: (raw: unknown) => EventCover | null,
): ShareOpening {
  const body = record(value);

  if (body.kind === 'passphrase')
    return { kind: 'passphrase', eventName: text(body.eventName), wrong: body.wrong === true };

  return { kind: 'share', share: asSharedBudget(body.share, coverOf) };
}
