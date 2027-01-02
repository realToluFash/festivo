import type { Lang } from './credits.ts';
import type { DemoLink } from './settings.ts';

/** sc-3944's states, on sc-3934's A page: one `?state=` per frame of BillingAccount, -Add and -PaySeparately. */
export const BA_STATES = [
  'ba-three',
  'ba-three-acme',
  'ba-lines',
  'ba-cancelled',
  'ba-loading',
  'ba-failed',
  'ba-add',
  'ba-add-loading',
  'ba-add-failed',
  'ba-add-empty',
  'ba-ask',
  'ba-ask-currency',
  'ba-ask-yearly',
  'ba-ask-yearly-currency',
  'ba-ask-free',
  'ba-ask-open',
  'ba-added',
  'ba-add-403',
  'ba-add-409',
  'ba-add-409-contract',
  'ba-leave',
  'ba-leave-self',
  'ba-left',
  'ba-leave-403',
  'ba-leave-409',
  'ba-keep',
  'ba-keep-acme',
  'ba-keep-other',
  'ba-keep-other-ire',
  'ba-kept',
  'ba-keep-403',
  'ba-keep-403-leaver',
  'ba-keep-403-other',
  'ba-keep-403-other-acme',
  'ba-keep-409-kept',
  'ba-keep-409-past',
  'ba-free',
  'ba-free-self',
  'ba-free-leave',
  'ba-free-leave-self',
  'ba-free-left',
  'ba-free-left-self',
  'ba-free-keep-409',
] as const;

export type BaState = (typeof BA_STATES)[number];

export function baStateOf(raw: string): BaState | null {
  return BA_STATES.find((state) => state === raw) ?? null;
}

export type Plan = 'enterprise' | 'free';

export type Period = 'month' | 'year';

export interface Org {
  id: string;
  name: string;
  plan: Plan | 'solo' | 'agency';
  renews: string;
  currency: 'USD' | 'EUR';
  price: number;
  /** Its own subscription's interval, which it keeps on joining. */
  period: Period;
  /** Its own subscription is past due or read-only (sc-3937). */
  open: boolean;
}

export type Line =
  { kind: 'joins' } | { kind: 'joinsOpen' } | { kind: 'leaves'; askedFrom: string } | null;

export interface AccountRow {
  org: Org;
  line: Line;
}

export type Said =
  | { kind: 'cancelled'; org: string }
  | { kind: 'added'; org: string; date: string | null }
  | { kind: 'addedOpen'; org: string }
  | { kind: 'left'; org: string; date: string }
  /** sc-138979: an organisation on Free leaves at once, with no renewal to wait for. */
  | { kind: 'leftNow'; org: string }
  | { kind: 'kept'; org: string; date: string }
  /** The words follow who chose Pay separately, not whose page it is: `leaverAsked` when the leaving organisation chose it for itself. */
  | { kind: 'keep403'; org: string; leaverAsked: boolean }
  | { kind: 'keep409Kept'; org: string }
  | { kind: 'keep409Past'; org: string; date: string };

export type Refusal = 'add403' | 'add409' | 'add409Contract' | 'leave403' | 'leave409';

export interface BaStart {
  here: string;
  rows: readonly AccountRow[];
  candidates: readonly Org[];
  card: 'loaded' | 'loading' | 'failed';
  said: Said | null;
  add: 'list' | 'loading' | 'failed' | null;
  asks: { kind: 'add' | 'leave'; org: string; refused: Refusal | null } | null;
}

/** The demo's today: a date this year shows no year. */
export const TODAY = '2026-12-01';

export const ORGS = {
  ire: {
    id: 'ire',
    name: 'Ìrè Events',
    plan: 'enterprise',
    renews: '2026-12-02',
    currency: 'USD',
    price: 249,
    period: 'month',
    open: false,
  },
  acme: {
    id: 'acme',
    name: 'Acme Events',
    plan: 'enterprise',
    renews: '2027-01-20',
    currency: 'USD',
    price: 249,
    period: 'month',
    open: false,
  },
  lagos: {
    id: 'lagos',
    name: 'Lagos Supper Club',
    plan: 'enterprise',
    renews: '2026-12-18',
    currency: 'USD',
    price: 249,
    period: 'month',
    open: false,
  },
  oduduwa: {
    id: 'oduduwa',
    name: 'Oduduwa Weddings',
    plan: 'enterprise',
    renews: '2026-12-14',
    currency: 'USD',
    price: 249,
    period: 'month',
    open: false,
  },
  maison: {
    id: 'maison',
    name: 'Maison Lumière',
    plan: 'enterprise',
    renews: '2027-01-06',
    currency: 'EUR',
    price: 229,
    period: 'month',
    open: false,
  },
  ireti: {
    id: 'ireti',
    name: 'Ireti Studio',
    plan: 'free',
    renews: '2026-12-01',
    currency: 'USD',
    price: 0,
    period: 'month',
    open: false,
  },
  harbour: {
    id: 'harbour',
    name: 'Harbour Lights',
    plan: 'enterprise',
    renews: '2027-03-15',
    currency: 'USD',
    price: 2490,
    period: 'year',
    open: false,
  },
  porto: {
    id: 'porto',
    name: 'Casa do Porto',
    plan: 'enterprise',
    renews: '2027-02-01',
    currency: 'EUR',
    price: 2290,
    period: 'year',
    open: false,
  },
  eko: {
    id: 'eko',
    name: 'Èkó Nights',
    plan: 'enterprise',
    renews: '2026-12-09',
    currency: 'USD',
    price: 249,
    period: 'month',
    open: true,
  },
} as const satisfies Record<string, Org>;

/** The account's currency, and Enterprise's list price in it for each interval (sc-3935's catalogue). */
export const ACCOUNT = { currency: 'USD', price: { month: 249, year: 2490 } } as const;

const on = (org: Org, line: Line = null): AccountRow => ({ org, line });
const leaving = (org: Org, askedFrom: string): AccountRow => on(org, { kind: 'leaves', askedFrom });

const ALONE: readonly AccountRow[] = [on(ORGS.ire)];
const THREE: readonly AccountRow[] = [on(ORGS.ire), on(ORGS.acme), on(ORGS.lagos)];
const CANDIDATES: readonly Org[] = [ORGS.oduduwa, ORGS.maison, ORGS.ireti, ORGS.eko];
const WITH_FREE: readonly AccountRow[] = [on(ORGS.ire), on(ORGS.acme), on(ORGS.ireti)];
const FREE_CANDIDATES: readonly Org[] = [ORGS.oduduwa, ORGS.maison, ORGS.eko];

const BA: BaStart = {
  here: 'ire',
  rows: ALONE,
  candidates: CANDIDATES,
  card: 'loaded',
  said: null,
  add: null,
  asks: null,
};

const THREE_START: BaStart = { ...BA, rows: THREE };

export function baStartOf(state: string): BaStart {
  const leaveFromIre = [on(ORGS.ire), leaving(ORGS.acme, 'ire'), on(ORGS.lagos)];
  const leaveFromAcme = [on(ORGS.ire), leaving(ORGS.acme, 'acme'), on(ORGS.lagos)];
  switch (state) {
    case 'ba-three':
      return THREE_START;
    case 'ba-three-acme':
      return { ...THREE_START, here: 'acme' };
    case 'ba-lines':
      return {
        ...BA,
        rows: [
          on(ORGS.ire),
          leaving(ORGS.acme, 'ire'),
          on(ORGS.lagos),
          on(ORGS.oduduwa, { kind: 'joins' }),
          on(ORGS.eko, { kind: 'joinsOpen' }),
        ],
        candidates: [ORGS.maison, ORGS.ireti],
      };
    case 'ba-cancelled':
      return { ...THREE_START, said: { kind: 'cancelled', org: ORGS.oduduwa.name } };
    case 'ba-loading':
      return { ...THREE_START, card: 'loading' };
    case 'ba-failed':
      return { ...THREE_START, card: 'failed' };
    case 'ba-add':
      return { ...THREE_START, add: 'list' };
    case 'ba-add-loading':
      return { ...THREE_START, add: 'loading' };
    case 'ba-add-failed':
      return { ...THREE_START, add: 'failed' };
    case 'ba-add-empty':
      return { ...THREE_START, candidates: [], add: 'list' };
    case 'ba-ask':
      return { ...THREE_START, asks: { kind: 'add', org: 'oduduwa', refused: null } };
    case 'ba-ask-currency':
      return { ...THREE_START, asks: { kind: 'add', org: 'maison', refused: null } };
    case 'ba-ask-yearly':
      return {
        ...THREE_START,
        candidates: [...CANDIDATES, ORGS.harbour],
        asks: { kind: 'add', org: 'harbour', refused: null },
      };
    case 'ba-ask-yearly-currency':
      return {
        ...THREE_START,
        candidates: [...CANDIDATES, ORGS.porto],
        asks: { kind: 'add', org: 'porto', refused: null },
      };
    case 'ba-ask-free':
      return { ...THREE_START, asks: { kind: 'add', org: 'ireti', refused: null } };
    case 'ba-ask-open':
      return { ...THREE_START, asks: { kind: 'add', org: 'eko', refused: null } };
    case 'ba-added':
      return {
        ...THREE_START,
        rows: [...THREE, on(ORGS.oduduwa, { kind: 'joins' })],
        candidates: [ORGS.maison, ORGS.ireti, ORGS.eko],
        said: { kind: 'added', org: ORGS.oduduwa.name, date: ORGS.oduduwa.renews },
      };
    case 'ba-add-403':
      return { ...THREE_START, asks: { kind: 'add', org: 'oduduwa', refused: 'add403' } };
    case 'ba-add-409':
      return { ...THREE_START, asks: { kind: 'add', org: 'oduduwa', refused: 'add409' } };
    case 'ba-add-409-contract':
      return { ...THREE_START, asks: { kind: 'add', org: 'oduduwa', refused: 'add409Contract' } };
    case 'ba-leave':
      return { ...THREE_START, asks: { kind: 'leave', org: 'acme', refused: null } };
    case 'ba-leave-self':
      return { ...THREE_START, asks: { kind: 'leave', org: 'ire', refused: null } };
    case 'ba-left':
      return {
        ...BA,
        rows: leaveFromIre,
        said: { kind: 'left', org: ORGS.acme.name, date: ORGS.acme.renews },
      };
    case 'ba-leave-403':
      return { ...THREE_START, asks: { kind: 'leave', org: 'acme', refused: 'leave403' } };
    case 'ba-leave-409':
      return {
        ...BA,
        rows: [on(ORGS.ire), on(ORGS.acme)],
        asks: { kind: 'leave', org: 'ire', refused: 'leave409' },
      };
    case 'ba-keep':
      return { ...BA, rows: leaveFromIre };
    case 'ba-keep-acme':
      return { ...BA, here: 'acme', rows: leaveFromAcme };
    case 'ba-keep-other':
      return { ...BA, here: 'acme', rows: leaveFromIre };
    case 'ba-keep-other-ire':
      return { ...BA, rows: leaveFromAcme };
    case 'ba-kept':
      return {
        ...THREE_START,
        said: { kind: 'kept', org: ORGS.acme.name, date: ORGS.acme.renews },
      };
    case 'ba-keep-403':
      return {
        ...BA,
        rows: leaveFromIre,
        said: { kind: 'keep403', org: ORGS.acme.name, leaverAsked: false },
      };
    case 'ba-keep-403-leaver':
      return {
        ...BA,
        here: 'acme',
        rows: leaveFromAcme,
        said: { kind: 'keep403', org: ORGS.acme.name, leaverAsked: true },
      };
    case 'ba-keep-403-other':
      return {
        ...BA,
        rows: leaveFromAcme,
        said: { kind: 'keep403', org: ORGS.acme.name, leaverAsked: true },
      };
    case 'ba-keep-403-other-acme':
      return {
        ...BA,
        here: 'acme',
        rows: leaveFromIre,
        said: { kind: 'keep403', org: ORGS.acme.name, leaverAsked: false },
      };
    case 'ba-keep-409-kept':
      return { ...THREE_START, said: { kind: 'keep409Kept', org: ORGS.acme.name } };
    case 'ba-keep-409-past':
      return {
        ...BA,
        rows: [on(ORGS.ire), on(ORGS.lagos)],
        said: { kind: 'keep409Past', org: ORGS.acme.name, date: ORGS.acme.renews },
      };
    case 'ba-free':
      return { ...BA, rows: WITH_FREE, candidates: FREE_CANDIDATES };
    case 'ba-free-self':
      return { ...BA, here: 'ireti', rows: WITH_FREE, candidates: FREE_CANDIDATES };
    case 'ba-free-leave':
      return {
        ...BA,
        rows: WITH_FREE,
        candidates: FREE_CANDIDATES,
        asks: { kind: 'leave', org: 'ireti', refused: null },
      };
    case 'ba-free-leave-self':
      return {
        ...BA,
        here: 'ireti',
        rows: WITH_FREE,
        candidates: FREE_CANDIDATES,
        asks: { kind: 'leave', org: 'ireti', refused: null },
      };
    case 'ba-free-left':
      return {
        ...BA,
        rows: [on(ORGS.ire), on(ORGS.acme)],
        said: { kind: 'leftNow', org: ORGS.ireti.name },
      };
    case 'ba-free-left-self':
      return {
        ...BA,
        here: 'ireti',
        rows: [on(ORGS.ireti)],
        candidates: [],
        said: { kind: 'leftNow', org: ORGS.ireti.name },
      };
    case 'ba-free-keep-409':
      return {
        ...BA,
        rows: [on(ORGS.ire), on(ORGS.acme)],
        said: { kind: 'keep409Past', org: ORGS.ireti.name, date: TODAY },
      };
    default:
      return BA;
  }
}

/** On Free means what a join means by it: the Free plan, so no renewal to wait for (sc-138979). */
export function leavesNow(org: Org): boolean {
  return org.plan === 'free';
}

export function orgOf(id: string): Org {
  return Object.values(ORGS).find((org) => org.id === id) ?? ORGS.ire;
}

export function ordered(rows: readonly AccountRow[], here: string, locale: string): AccountRow[] {
  const order = new Intl.Collator(locale);

  return [...rows].sort((a, b) =>
    a.org.id === here ? -1 : b.org.id === here ? 1 : order.compare(a.org.name, b.org.name),
  );
}

export function byName(orgs: readonly Org[], locale: string): Org[] {
  const order = new Intl.Collator(locale);

  return [...orgs].sort((a, b) => order.compare(a.name, b.name));
}

/** The organisations the account pays for now: a joining one is not on it yet; a leaving one is until its renewal. */
export function paidFor(rows: readonly AccountRow[]): number {
  return rows.filter((row) => row.line?.kind !== 'joins' && row.line?.kind !== 'joinsOpen').length;
}

/** Keep it on this account is the side that asked's: the leaving organisation when it asked for itself, any other when one of them did. */
export function keepsHere(row: AccountRow, here: string): boolean {
  if (row.line?.kind !== 'leaves') return false;
  const fromLeaver = row.line.askedFrom === row.org.id;

  return fromLeaver ? here === row.org.id : here !== row.org.id;
}

export function rowDate(iso: string, locale: string): string {
  const year = iso.slice(0, 4) !== TODAY.slice(0, 4);

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}

/** An ISO code with the amount, since a symbol alone cannot tell one dollar from another. */
export function isoMoney(amount: number, currency: string, locale: string): string {
  return `${currency} ${new Intl.NumberFormat(locale).format(amount)}`;
}

export function andList(names: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);
}

const num = (n: number, locale: string) => new Intl.NumberFormat(locale).format(n);

/** The board's English and, for length at 320 only, French as l10n's catalogue has it (`planAndBilling.account`). */
export const BA_WORDS = {
  en: {
    title: 'On this account',
    thisOrg: 'This organisation',
    plans: { enterprise: 'Enterprise', agency: 'Agency', solo: 'Solo', free: 'Free' } as Record<
      Org['plan'],
      string
    >,
    share: (n: number, currency: string, l: string) =>
      `${num(n, l)} organisations share this account’s payment method and credits, all in ${currency}.`,
    alone: 'Only this organisation is on this account.',
    shared: (n: number, l: string) =>
      `This account’s, shared by the ${num(n, l)} organisations on it`,
    includes: (org: string, n: number, l: string) =>
      `${org} includes ${num(n, l)} credits each month`,
    joins: (date: string) => `Joins on ${date}`,
    joinsOpen: 'Joins once its open payment is settled',
    leaves: (date: string) => `Pays separately from ${date}`,
    add: 'Add an organisation',
    needsMethod: 'Add a payment method to pay for other organisations here.',
    settleFirst: 'Settle this account’s open payment to add an organisation.',
    payAsk: 'Pay separately…',
    payCancel: 'Pay separately',
    payAskName: (org: string) => `Pay separately for ${org}…`,
    payCancelName: (org: string) => `Pay separately: ${org} won’t join`,
    keep: 'Keep it on this account',
    keepName: (org: string) => `Keep it on this account: ${org}`,
    said: {
      cancelled: (org: string) => `${org} won’t join this account. Nothing was charged.`,
      added: (org: string, date: string) => `${org} joins this account on ${date}.`,
      addedNow: (org: string) => `${org} is on this account now.`,
      addedOpen: (org: string) => `${org} joins this account once its open payment is settled.`,
      left: (org: string, date: string) =>
        `${org} pays separately from ${date}. Until then, nothing changes.`,
      leftNow: (org: string) => `${org} now pays separately.`,
      kept: (org: string, date: string) =>
        `${org} stays on this account. Nothing changes on ${date}.`,
      keep403Payer: (org: string) =>
        `Only someone who manages billing in an organisation staying on this account can keep ${org} on it. Nothing has changed.`,
      keep403Leaver: (org: string) =>
        `Only someone who manages billing in ${org} can keep it on this account. Nothing has changed.`,
      keep409Kept: (org: string) =>
        `${org} is already staying on this account. Nothing has changed.`,
      keep409Past: (org: string, date: string) =>
        `${org} has paid separately since ${date}. To pay for it here again, use Add an organisation. Nothing has changed.`,
    },
    didNotLoad: 'On this account did not load.',
    listTitle: 'Add an organisation',
    listLine: 'Organisations where you also manage billing.',
    listLoading: 'Loading your organisations…',
    listFailed: 'Your organisations did not load.',
    listFailedLine: 'Check your connection and try again. Nothing has changed.',
    empty: 'There’s no other organisation where you manage billing.',
    cancel: 'Cancel',
    close: 'Close',
    addTitle: (org: string) => `Add ${org} to this account?`,
    addGo: (org: string) => `Add ${org}`,
    adding: 'Adding…',
    joinsAt: (org: string, date: string) =>
      `${org} joins this account on ${date}, at its next renewal.`,
    joinsFree: (org: string) => `${org} is on Free, so it joins now.`,
    joinsAfterOpen: (org: string) =>
      `${org} joins at its first renewal after its open payment is settled.`,
    stays: (plan: string, price: string, period: Period) =>
      `It stays on ${plan} at ${price} ${period === 'year' ? 'a year' : 'a month'}.`,
    now: 'Now',
    from: (date: string) => `From ${date}`,
    priceLine: (plan: string, price: string, period: Period) =>
      `${plan} at ${price} ${period === 'year' ? 'a year' : 'a month'}`,
    pays: (method: string) =>
      `From then it’s paid with ${method}, and it uses this account’s credits.`,
    paysNow: (method: string) =>
      `From now it uses this account’s credits, and ${method} pays if it changes plan.`,
    until: 'Until then, it pays as it does now.',
    leaveTitle: (org: string) => `Let ${org} pay separately?`,
    leaveLine: (org: string, date: string) =>
      `From ${date}, its next renewal, ${org} pays on its own, on Free from that date.`,
    leaveLineNow: (org: string) => `${org} pays on its own from now, on Free.`,
    leaveCredits: 'The credits stay on this account, with its balance.',
    leaveCreditsSelf: (others: string) =>
      `The credits stay on this account, with ${others}, which keep them.`,
    leaveGo: (org: string) => `Take ${org} off this account`,
    taking: 'Taking it off…',
    refused: {
      add403: (org: string) =>
        `Only someone who manages billing in both organisations can add ${org} here. Nothing has changed.`,
      add409: (org: string) =>
        `${org} is already on or joining a billing account. Nothing has changed.`,
      add409Contract: (org: string) =>
        `${org} is now paid by invoice under a contract, so it cannot join this account. Nothing has changed.`,
      leave403: (org: string) =>
        `Only someone who manages billing in ${org} or in an organisation on this account can do this. Nothing has changed.`,
      leave409: (org: string) =>
        `${org} is the only organisation on this account now, so it has no other to pay separately from. Nothing has changed.`,
    },
  },
  fr: {
    title: 'Sur ce compte',
    thisOrg: 'Cette organisation',
    plans: { enterprise: 'Entreprise', agency: 'Agency', solo: 'Solo', free: 'Gratuit' } as Record<
      Org['plan'],
      string
    >,
    share: (n: number, currency: string, l: string) =>
      `${num(n, l)} organisations partagent le moyen de paiement et les crédits de ce compte, le tout en ${currency}.`,
    alone: 'Seule cette organisation est sur ce compte.',
    shared: (n: number, l: string) =>
      `Crédits du compte, partagés par les ${num(n, l)} organisations qui en font partie`,
    includes: (org: string, n: number, l: string) => `${org} inclut ${num(n, l)} crédits par mois`,
    joins: (date: string) => `Rejoint le compte le ${date}`,
    joinsOpen: 'Rejoint le compte une fois son paiement en attente réglé',
    leaves: (date: string) => `Paie séparément à partir du ${date}`,
    add: 'Ajouter une organisation',
    needsMethod: 'Ajoutez un moyen de paiement pour payer ici d’autres organisations.',
    settleFirst: 'Réglez le paiement en attente de ce compte pour ajouter une organisation.',
    payAsk: 'Payer séparément…',
    payCancel: 'Payer séparément',
    payAskName: (org: string) => `Faire payer ${org} séparément…`,
    payCancelName: (org: string) => `Payer séparément : ${org} ne rejoindra pas le compte`,
    keep: 'La garder sur ce compte',
    keepName: (org: string) => `La garder sur ce compte : ${org}`,
    said: {
      cancelled: (org: string) => `${org} ne rejoindra pas ce compte. Rien n’a été facturé.`,
      added: (org: string, date: string) => `${org} rejoint ce compte le ${date}.`,
      addedNow: (org: string) => `${org} est désormais sur ce compte.`,
      addedOpen: (org: string) =>
        `${org} rejoindra ce compte une fois son paiement en attente réglé.`,
      left: (org: string, date: string) =>
        `${org} paiera séparément à partir du ${date}. D’ici là, rien ne change.`,
      leftNow: (org: string) => `${org} paie désormais séparément.`,
      kept: (org: string, date: string) => `${org} reste sur ce compte. Rien ne change le ${date}.`,
      keep403Payer: (org: string) =>
        `Seule une personne qui gère la facturation d’une organisation restant sur ce compte peut y garder ${org}. Rien n’a été modifié.`,
      keep403Leaver: (org: string) =>
        `Seule une personne qui gère la facturation de ${org} peut la garder sur ce compte. Rien n’a été modifié.`,
      keep409Kept: (org: string) => `${org} va déjà rester sur ce compte. Rien n’a été modifié.`,
      keep409Past: (org: string, date: string) =>
        `${org} paie séparément depuis le ${date}. Pour la faire payer de nouveau ici, utilisez Ajouter une organisation. Rien n’a été modifié.`,
    },
    didNotLoad: 'Sur ce compte ne s’est pas chargé.',
    listTitle: 'Ajouter une organisation',
    listLine: 'Les organisations dont vous gérez aussi la facturation.',
    listLoading: 'Chargement de vos organisations…',
    listFailed: 'Vos organisations ne se sont pas chargées.',
    listFailedLine: 'Vérifiez votre connexion et réessayez. Rien n’a été modifié.',
    empty: 'Il n’y a aucune autre organisation dont vous gérez la facturation.',
    cancel: 'Annuler',
    close: 'Fermer',
    addTitle: (org: string) => `Ajouter ${org} à ce compte ?`,
    addGo: (org: string) => `Ajouter ${org}`,
    adding: 'Ajout en cours…',
    joinsAt: (org: string, date: string) =>
      `${org} rejoint ce compte le ${date}, à son prochain renouvellement.`,
    joinsFree: (org: string) =>
      `${org} est sur le forfait Gratuit : elle rejoint donc le compte maintenant.`,
    joinsAfterOpen: (org: string) =>
      `${org} rejoint le compte à son premier renouvellement après le règlement de son paiement en attente.`,
    stays: (plan: string, price: string, period: Period) =>
      `Elle reste sur ${plan} à ${price} ${period === 'year' ? 'par an' : 'par mois'}.`,
    now: 'Maintenant',
    from: (date: string) => `À partir du ${date}`,
    priceLine: (plan: string, price: string, period: Period) =>
      `${plan} à ${price} ${period === 'year' ? 'par an' : 'par mois'}`,
    pays: (method: string) =>
      `À partir de cette date, elle est payée avec ${method} et utilise les crédits de ce compte.`,
    paysNow: (method: string) =>
      `Dès maintenant, elle utilise les crédits de ce compte, et ${method} paie si elle change de forfait.`,
    until: 'D’ici là, elle paie comme aujourd’hui.',
    leaveTitle: (org: string) => `Faire payer ${org} séparément ?`,
    leaveLine: (org: string, date: string) =>
      `À partir du ${date}, son prochain renouvellement, ${org} paie de son côté, avec le forfait Gratuit à compter de cette date.`,
    leaveLineNow: (org: string) =>
      `${org} paie de son côté dès maintenant, avec le forfait Gratuit.`,
    leaveCredits: 'Les crédits restent sur ce compte, avec son solde.',
    leaveCreditsSelf: (others: string) =>
      `Les crédits restent sur ce compte, avec ${others}, qui les conservent.`,
    leaveGo: (org: string) => `Retirer ${org} de ce compte`,
    taking: 'Retrait en cours…',
    refused: {
      add403: (org: string) =>
        `Seule une personne qui gère la facturation dans les deux organisations peut ajouter ${org} ici. Rien n’a été modifié.`,
      add409: (org: string) =>
        `${org} est déjà sur un compte de facturation, ou sur le point de le rejoindre. Rien n’a été modifié.`,
      add409Contract: (org: string) =>
        `${org} règle désormais par facture, selon un contrat, et ne peut donc pas rejoindre ce compte. Rien n’a été modifié.`,
      leave403: (org: string) =>
        `Seule une personne qui gère la facturation dans ${org} ou dans une organisation de ce compte peut le faire. Rien n’a été modifié.`,
      leave409: (org: string) =>
        `${org} est désormais la seule organisation de ce compte : il n’y en a pas d’autre dont elle puisse se séparer pour payer. Rien n’a été modifié.`,
    },
  },
} as const;

export type BaWords = (typeof BA_WORDS)[Lang];

const at = (state: string, name: string, more = ''): DemoLink => ({
  to: `/demo/settings/plan-and-billing?state=${state}${more}`,
  name,
});

export const BA_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'On this account',
    states: [
      at('a', 'One organisation: the whole page, with Add an organisation'),
      at('ba-three', 'Three organisations, from Ìrè Events'),
      at('ba-three-acme', 'The same account from Acme Events: one balance, one method'),
      at('ba-lines', 'Each row’s line: joins, joins once paid, pays separately'),
      at('ba-cancelled', 'A join cancelled'),
      at('ba-three', 'billing.read: the rows and nothing to press', '&as=julien'),
      at('ba-loading', 'The card loading'),
      at('ba-failed', 'The card did not load, then Try again'),
    ],
  },
  {
    name: 'Add an organisation',
    states: [
      at('ba-add', 'The list'),
      at('ba-add-loading', 'The list loading'),
      at('ba-add-failed', 'The list did not load'),
      at('ba-add-empty', 'No other organisation to add'),
      at('a-free', 'No payment method: the line in place of the button'),
      at('a-failed', 'An open payment: the line in place of the button'),
      at('a-contract', 'Paid by invoice under a contract: no Add and no line'),
      at('ba-ask', 'The question, joining at its renewal'),
      at('ba-ask-currency', 'The question, from EUR 229 to USD 249 a month'),
      at('ba-ask-yearly', 'The question, billed yearly: it stays at USD 2,490 a year'),
      at(
        'ba-ask-yearly-currency',
        'The question, billed yearly, from EUR 2,290 to USD 2,490 a year',
      ),
      at('ba-ask-free', 'The question, on Free: it joins now'),
      at('ba-ask-open', 'The question, with an open payment of its own'),
      at('ba-added', 'The card once added'),
      at('ba-add-403', 'Refused: 403'),
      at('ba-add-409', 'Refused: 409, already on or joining an account'),
      at('ba-add-409-contract', 'Refused: 409, put on a contract while the question was open'),
    ],
  },
  {
    name: 'Pay separately',
    states: [
      at('ba-leave', 'The question for another organisation'),
      at('ba-leave-self', 'The question for this organisation'),
      at('ba-left', 'The card once confirmed'),
      at('ba-leave-403', 'Refused: 403'),
      at('ba-leave-409', 'Refused: 409, the only organisation'),
    ],
  },
  {
    name: 'Pay separately, an organisation on Free (sc-138979)',
    states: [
      at('ba-free', 'Ireti Studio on Free on the account, from Ìrè Events'),
      at('ba-free-self', 'The same account from Ireti Studio'),
      at('ba-free-leave', 'The question from Ìrè Events: from now, no date'),
      at('ba-free-leave-self', 'The question from Ireti Studio’s own row'),
      at('ba-free-left', 'Once confirmed, from Ìrè Events: the row is gone'),
      at('ba-free-left-self', 'Once confirmed, from Ireti Studio: its own account, on Free'),
      at('ba-free-keep-409', 'Keep sent from a page left open: refused, 409'),
    ],
  },
  {
    name: 'Keep it on this account',
    states: [
      at('ba-keep', 'Offered from Ìrè Events, which chose Pay separately for Acme Events'),
      at('ba-keep-acme', 'Offered from Acme Events, which chose it for itself'),
      at('ba-kept', 'Pressed'),
      at('ba-keep-other', 'From Acme Events, Ìrè Events asked: nothing to press'),
      at('ba-keep-other-ire', 'From Ìrè Events, Acme Events asked: nothing to press'),
      at('ba-keep', 'billing.read: nothing to press', '&as=julien'),
      at('ba-keep-403', 'Refused: 403, from Ìrè Events, which asked'),
      at('ba-keep-403-leaver', 'Refused: 403, from Acme Events, which asked for itself'),
      at('ba-keep-403-other', 'Refused: 403, from Ìrè Events, Acme Events asked: its words'),
      at('ba-keep-403-other-acme', 'Refused: 403, from Acme Events, Ìrè Events asked: its words'),
      at('ba-keep-409-kept', 'Refused: 409, already kept'),
      at('ba-keep-409-past', 'Refused: 409, past its renewal'),
    ],
  },
  {
    name: 'Invoices and payments, for three organisations',
    states: [at('invoices-orgs', 'Every status, each subscription naming its organisation')],
  },
  {
    name: 'At 320 px, in French length',
    states: [
      at('ba-lines', 'Each row’s line in French', '&lang=fr'),
      at('ba-keep', 'Keep it on this account in French', '&lang=fr'),
      at('ba-kept', 'Pressed, in French', '&lang=fr'),
      at('ba-keep-403', 'Refused: 403, in French', '&lang=fr'),
      at('ba-leave', 'Pay separately’s question: its buttons stack', '&lang=fr'),
      at('ba-free-leave', 'The question for an organisation on Free, in French', '&lang=fr'),
      at('ba-free-leave-self', 'The same from its own row, in French', '&lang=fr'),
      at('ba-free-left', 'Once confirmed, from Ìrè Events, in French', '&lang=fr'),
      at('ba-free-left-self', 'Once confirmed, from Ireti Studio, in French', '&lang=fr'),
      at('ba-add-409-contract', 'Refused: 409, on a contract, in French', '&lang=fr'),
      at('ba-ask-currency', 'The question in French', '&lang=fr'),
      at('ba-ask-yearly-currency', 'The question, billed yearly, in French', '&lang=fr'),
    ],
  },
];
