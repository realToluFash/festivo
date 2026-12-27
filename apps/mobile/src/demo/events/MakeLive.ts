import { makeLiveHostError } from '@soirely/domain';

import type { AskConfirm } from '../../components/AskLayer.tsx';
import { DRAFT_COUNTS, DRAFT_GUESTS } from '../guests/GuestsSample.ts';
import {
  ALL_CLOSED,
  type Closed,
  type Routes,
  TWO_CLOSED,
  routesOf,
  smsWhyOf,
} from '../messages/CannotText.ts';
import { CTW } from '../messages/CannotTextWords.ts';
import { formatCount } from '../messages/MessagesSample.ts';
import { W as MW } from '../messages/MessagesWords.ts';
import { STOP_SEEN, type SoirelyStop, onSendPress, refusedNow } from '../messages/SoirelyStop.ts';
import { LIVE, W, liveCounted, sayLive, t, usesKey } from './EventsWords.ts';
import type { SampleEvent } from './EventsSample.ts';

export const MAKE_LIVE_STATES = [
  'makeLive',
  'makeLiveMaking',
  'makeLiveNotMade',
  'makeLiveHost',
  'makeLiveHostBlank',
  'makeLiveStillNoHost',
  'makeLiveNowHosted',
  'makeLiveChanged',
  'makeLiveCannotSend',
  'makeLiveOffer',
  'makeLiveOfferEmail',
  'makeLiveOfferOne',
  'makeLiveOfferWaits',
  'makeLiveOfferPart',
  'makeLiveOfferWhatsApp',
  'makeLiveOfferWhatsAppOnly',
  'makeLiveOfferWhatsAppWaits',
  'makeLiveOfferNoEmail',
  'makeLiveOfferWhatsAppNoEmail',
  'makeLiveOfferWhatsAppNoEmailEs',
  'makeLiveOfferWhatsAppNoEmailFr',
  'makeLiveOfferWhatsAppNoEmailPt',
  'makeLiveOfferSending',
  'makeLiveOfferSent',
  'makeLiveOfferNotYet',
  'makeLiveOfferNotSent',
  'makeLiveOfferNobody',
  'makeLiveOfferRefused',
  'makeLiveOfferForbidden',
  'makeLiveOfferNotAvailable',
  'makeLiveCannotText',
  'makeLiveCannotTextOne',
  'makeLiveCannotTextNobody',
  'makeLiveCannotTextMixed',
  'makeLiveCannotTextCloses',
  'makeLiveEndPassed',
  'makeLivePlanLimit',
  'makeLiveNoOffer',
  'madeLive',
  'makeLiveOfferMessagesStopped',
] as const;
export type MakeLiveState = (typeof MAKE_LIVE_STATES)[number];

export function makeLiveStateOf(state: string | null): MakeLiveState | null {
  return MAKE_LIVE_STATES.find((one) => one === state) ?? null;
}

export const MAKE_LIVE_EVENT = 'evt-draft-4';
const PASSED_EVENT = 'evt-shower-2';
const EMPTY_EVENT = 'evt-cena-4';

export interface LiveSeed {
  event: string;
  hosts: readonly string[] | null;
  live: boolean;
}

const HOSTED: LiveSeed = { event: MAKE_LIVE_EVENT, hosts: ['Bisi Akindele'], live: false };
const HOSTED_LIVE: LiveSeed = { ...HOSTED, live: true };
/** Host 1 as typed before somebody else's save (sc-22143's 412), and the hosts that save gave it. */
export const KEPT_HOST = 'Bisi Akindele';
const HOSTED_MEANWHILE = ['Bisi Akindele', 'Kola Mensah'];

/** A sample plan and its figure: today's API has no limit (`UnlimitedActiveEvents`), so neither comes from the product. */
export const PLAN_LIMIT = { plan: 'Free', count: 3 } as const;

const NO_OFFER: LiveSeed = { event: EMPTY_EVENT, hosts: ['Fundación Lucía'], live: false };

const SEEDS: Record<MakeLiveState, LiveSeed> = {
  makeLive: HOSTED,
  makeLiveMaking: HOSTED,
  makeLiveNotMade: HOSTED,
  makeLiveHost: { event: MAKE_LIVE_EVENT, hosts: [], live: false },
  makeLiveHostBlank: { event: MAKE_LIVE_EVENT, hosts: [], live: false },
  makeLiveStillNoHost: { event: MAKE_LIVE_EVENT, hosts: [], live: false },
  makeLiveNowHosted: { event: MAKE_LIVE_EVENT, hosts: HOSTED_MEANWHILE, live: false },
  makeLiveChanged: HOSTED_LIVE,
  makeLiveCannotSend: HOSTED,
  makeLiveOffer: HOSTED_LIVE,
  makeLiveOfferEmail: HOSTED_LIVE,
  makeLiveOfferOne: HOSTED_LIVE,
  makeLiveOfferWaits: HOSTED_LIVE,
  makeLiveOfferPart: HOSTED_LIVE,
  makeLiveOfferWhatsApp: HOSTED_LIVE,
  makeLiveOfferWhatsAppOnly: HOSTED_LIVE,
  makeLiveOfferWhatsAppWaits: HOSTED_LIVE,
  makeLiveOfferNoEmail: HOSTED_LIVE,
  makeLiveOfferWhatsAppNoEmail: HOSTED_LIVE,
  makeLiveOfferWhatsAppNoEmailEs: HOSTED_LIVE,
  makeLiveOfferWhatsAppNoEmailFr: HOSTED_LIVE,
  makeLiveOfferWhatsAppNoEmailPt: HOSTED_LIVE,
  makeLiveOfferSending: HOSTED_LIVE,
  makeLiveOfferSent: HOSTED_LIVE,
  makeLiveOfferNotYet: HOSTED_LIVE,
  makeLiveOfferNotSent: HOSTED_LIVE,
  makeLiveOfferMessagesStopped: HOSTED_LIVE,
  makeLiveOfferNobody: HOSTED_LIVE,
  makeLiveOfferRefused: HOSTED_LIVE,
  makeLiveOfferForbidden: HOSTED_LIVE,
  makeLiveOfferNotAvailable: HOSTED_LIVE,
  makeLiveCannotText: HOSTED_LIVE,
  makeLiveCannotTextOne: HOSTED_LIVE,
  makeLiveCannotTextNobody: HOSTED_LIVE,
  makeLiveCannotTextMixed: HOSTED_LIVE,
  makeLiveCannotTextCloses: HOSTED_LIVE,
  makeLiveEndPassed: { event: PASSED_EVENT, hosts: null, live: false },
  makeLivePlanLimit: HOSTED,
  makeLiveNoOffer: NO_OFFER,
  madeLive: { ...NO_OFFER, live: true },
};

export function liveSeedOf(state: MakeLiveState): LiveSeed {
  return SEEDS[state];
}

export function seededEvent(event: SampleEvent, state: MakeLiveState): SampleEvent {
  const seed = SEEDS[state];
  const hosted =
    seed.hosts != null && seed.event === event.id ? { ...event, hosts: seed.hosts } : event;

  return seed.live ? { ...hosted, status: 'live' } : hosted;
}

export interface Reach {
  guests: number;
  unreachable: number;
  texts: readonly number[];
  balance: number;
  maySend: boolean;
  /** Each WhatsApp invitation sent in place of a text (sc-45251), at its number's country's rate. */
  whatsApp: readonly number[];
  /** Who a text reaches, while a guest's country is closed (sc-201616). */
  routes?: Routes;
  /** The same guests once the last country closes, which Send them finds. */
  closes?: Reach;
}

const GSM_7 =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_7_TWICE = '^{}\\[~]|€';
/** sc-1526's link as built: the address and a 256-bit token (#45622). */
export const LINK_CHARS = 'https://soirely.com/i/'.length + Math.ceil(256 / 6);

export function isGsm7(text: string): boolean {
  return [...text].every((one) => GSM_7.includes(one) || GSM_7_TWICE.includes(one));
}

/** A text is sent in GSM-7 when every character is in its alphabet, else in UCS-2. */
export function smsEncoding(text: string): 'GSM-7' | 'UCS-2' {
  return isGsm7(text) ? 'GSM-7' : 'UCS-2';
}

/** sc-3946's rule, as the API's PlainPunctuation has it: typographic punctuation goes as its plain equivalent, letters never change. */
const PLAIN_MARKS: readonly [RegExp, string][] = [
  [/[\u2018\u2019\u201A\u201B\u2032\u2039\u203A]/gu, "'"],
  [/[\u201C-\u201F\u2033\u00AB\u00BB]/gu, '"'],
  [/[\u2010-\u2015\u2212]/gu, '-'],
  [/\u2026/gu, '...'],
  [/[\u00A0\u2009\u202F]/gu, ' '],
];

export function plain(value: string): string {
  return PLAIN_MARKS.reduce((text, [from, to]) => text.replace(from, to), value);
}

/** Every text Soirely sends, as sent: typographic punctuation plain; a first text to a number ends on the STOP line. */
export function asSent(written: string, first: boolean): string {
  return first ? `${plain(written)}\n${LIVE.smsStop}` : plain(written);
}

/** GSM-7 to 160 characters, then 153 a part; any other character makes it UCS-2, 70 then 67. */
export function smsParts(text: string): number {
  const chars = [...text];

  if (!isGsm7(text)) return chars.length <= 70 ? 1 : Math.ceil(chars.length / 67);

  const length = chars.reduce((sum, one) => sum + (GSM_7_TWICE.includes(one) ? 2 : 1), 0);

  return length <= 160 ? 1 : Math.ceil(length / 153);
}

/** A sample of sc-3928's unit-cost table: the credits one part costs, by the number's country. */
export const PART_CREDITS = {
  US: 2,
  GB: 9,
  FR: 13,
  ES: 14,
  PT: 8,
  BR: 10,
  MX: 29,
  NG: 62,
} as const;
export type PartCountry = keyof typeof PART_CREDITS;

const DIALLING: readonly (readonly [string, PartCountry])[] = [
  ['+234', 'NG'],
  ['+351', 'PT'],
  ['+44', 'GB'],
  ['+33', 'FR'],
  ['+34', 'ES'],
  ['+55', 'BR'],
  ['+52', 'MX'],
  ['+1', 'US'],
];

export function countryOf(phone: string): PartCountry | null {
  return DIALLING.find(([code]) => phone.startsWith(code))?.[1] ?? null;
}

export interface PricedText {
  phone: string;
  parts: number;
}

export function textCost({ phone, parts }: PricedText): number {
  const country = countryOf(phone);
  if (country == null) throw new Error(`No rate for ${phone}`);

  return parts * PART_CREDITS[country];
}

export type Category = 'utility' | 'marketing';

/** A sample of sc-3928's WhatsApp rates by the number's country; Meta's marketing rate does not reach US numbers. */
const WHATSAPP_CREDITS: Partial<Record<PartCountry, Record<Category, number | null>>> = {
  NG: { utility: 2, marketing: 10 },
  BR: { utility: 2, marketing: 12 },
  GB: { utility: 5, marketing: 12 },
  US: { utility: 1, marketing: null },
};

export function whatsAppCost(phone: string, category: Category): number | null {
  const country = countryOf(phone);

  return country == null ? null : (WHATSAPP_CREDITS[country]?.[category] ?? null);
}

export function priceOf(texts: readonly PricedText[]): number {
  return texts.reduce((sum, one) => sum + textCost(one), 0);
}

type Invited = Pick<SampleEvent, 'name' | 'hosts' | 'startsAt' | 'timeZone'>;

/** The first text to a number, without a Reply by date, ends on the STOP line. */
export function inviteTextOf(event: Invited, greeting: string): { text: string; parts: number } {
  const hosts = new Intl.ListFormat('en', { type: 'conjunction', style: 'long' }).format(
    event.hosts,
  );
  const date = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: event.timeZone,
  }).format(new Date(event.startsAt));
  const text = asSent(sayLive.inviteText(hosts, greeting, event.name, date), false);

  return { text, parts: smsParts(asSent(`${text}${'x'.repeat(LINK_CHARS)}`, true)) };
}

export const OFFER_MOBILES: readonly { name: string; phone: string }[] = DRAFT_GUESTS.flatMap(
  ({ name, phone }) => (phone == null ? [] : [{ name, phone }]),
);
export const OFFER_BALANCE = 250;

export interface WhatsAppAgreed {
  category: Category;
  agreed: readonly string[];
}

/** Who agreed to WhatsApp in the states that send it, and the category Meta approved the template in (sc-45251). */
const WHATSAPP: Partial<Record<MakeLiveState, WhatsAppAgreed>> = {
  makeLiveOfferWhatsApp: { category: 'marketing', agreed: ['Tola Bakare', 'Grace Mensah'] },
  makeLiveOfferWhatsAppOnly: {
    category: 'utility',
    agreed: ['Tola Bakare', 'Grace Mensah', 'Ryan Cole'],
  },
  makeLiveOfferWhatsAppWaits: { category: 'marketing', agreed: ['Tola Bakare', 'Grace Mensah'] },
  makeLiveOfferWhatsAppNoEmail: { category: 'marketing', agreed: ['Tola Bakare', 'Grace Mensah'] },
  makeLiveOfferWhatsAppNoEmailEs: {
    category: 'marketing',
    agreed: ['Tola Bakare', 'Grace Mensah'],
  },
  makeLiveOfferWhatsAppNoEmailFr: {
    category: 'marketing',
    agreed: ['Tola Bakare', 'Grace Mensah'],
  },
  makeLiveOfferWhatsAppNoEmailPt: {
    category: 'marketing',
    agreed: ['Tola Bakare', 'Grace Mensah'],
  },
};

export function whatsAppAgreedOf(state: string | null): WhatsAppAgreed | null {
  const live = makeLiveStateOf(state);

  return live == null ? null : (WHATSAPP[live] ?? null);
}

/** The engagement's offer: Guests' Not yet invited less the companions, those no channel reaches, and the three mobiles in the order they are taken, each by WhatsApp in place of the text where they agreed. */
export function sampleReach(event: Invited, wa: WhatsAppAgreed | null = null): Reach {
  const companions = DRAFT_GUESTS.reduce((sum, one) => sum + one.companions.length, 0);
  const unreachable = DRAFT_GUESTS.filter((one) => one.email == null && one.phone == null).length;
  const byWhatsApp = ({ name, phone }: { name: string; phone: string }) =>
    wa != null && wa.agreed.includes(name) ? whatsAppCost(phone, wa.category) : null;
  const texts = OFFER_MOBILES.filter((one) => byWhatsApp(one) == null).map(({ name, phone }) =>
    textCost({ phone, parts: inviteTextOf(event, name).parts }),
  );

  return {
    guests: DRAFT_COUNTS.notyet - companions,
    unreachable,
    texts,
    balance: OFFER_BALANCE,
    maySend: true,
    whatsApp: OFFER_MOBILES.flatMap((one) => byWhatsApp(one) ?? []),
  };
}

export interface CannotTextOffer {
  guests: readonly { name: string; email: string | null; phone: string | null }[];
  closed: Closed;
}

const ABROAD = ['Ryan Cole', 'Tola Bakare', 'Grace Mensah'];

function draftGuests(names: readonly string[], email: boolean): CannotTextOffer['guests'] {
  return names.flatMap((name) =>
    DRAFT_GUESTS.filter((one) => one.name === name).map((one) => ({
      name,
      email: email ? one.email : null,
      phone: one.phone,
    })),
  );
}

/** The guests of the states with a country Soirely cannot text; null in every other. */
export function cannotTextOfferOf(state: string | null): CannotTextOffer | null {
  switch (makeLiveStateOf(state)) {
    case 'makeLiveCannotText':
      return { guests: draftGuests(ABROAD, true), closed: TWO_CLOSED };
    case 'makeLiveCannotTextOne':
      return { guests: draftGuests(['Tola Bakare'], true), closed: TWO_CLOSED };
    case 'makeLiveCannotTextNobody':
      return { guests: draftGuests(ABROAD, false), closed: ALL_CLOSED };
    case 'makeLiveCannotTextMixed':
      return {
        guests: [
          { name: 'Joaquín Ruiz', email: null, phone: null },
          ...draftGuests(['Ryan Cole', 'Tola Bakare'], false),
        ],
        closed: ALL_CLOSED,
      };
    case 'makeLiveCannotTextCloses':
      return { guests: draftGuests(ABROAD, false), closed: TWO_CLOSED };
    default:
      return null;
  }
}

const textedAs = ({ phone }: { phone: string | null }) => ({
  mobile: phone != null,
  country: phone == null ? undefined : (countryOf(phone) ?? undefined),
});

/** The offer's guests a text can go to. */
export function textableIn({ guests, closed }: CannotTextOffer): readonly {
  name: string;
  email: string | null;
  phone: string;
}[] {
  return guests.flatMap(({ name, email, phone }) =>
    phone == null || smsWhyOf(textedAs({ phone }), closed) != null ? [] : [{ name, email, phone }],
  );
}

function cannotTextReachIn(event: Invited, offer: CannotTextOffer): Reach {
  const texted = textableIn(offer);
  const routes = routesOf(
    offer.guests.map((one) => ({ name: one.name, email: one.email != null, ...textedAs(one) })),
    offer.closed,
  );

  return {
    guests: offer.guests.length,
    unreachable: offer.guests.filter(
      (one) => one.email == null && !texted.some(({ name }) => name === one.name),
    ).length,
    texts: texted.map(({ name, phone }) =>
      textCost({ phone, parts: inviteTextOf(event, name).parts }),
    ),
    balance: OFFER_BALANCE,
    maySend: true,
    whatsApp: [],
    ...(routes == null ? {} : { routes }),
  };
}

const NOBODY_ON_LIST: Reach = {
  guests: 0,
  unreachable: 0,
  texts: [],
  balance: OFFER_BALANCE,
  maySend: true,
  whatsApp: [],
};

export function reachOf(state: string | null, event: SampleEvent): Reach {
  if (event.id !== MAKE_LIVE_EVENT) return NOBODY_ON_LIST;
  const live = makeLiveStateOf(state);
  const offer = cannotTextOfferOf(live);
  if (offer != null)
    return {
      ...cannotTextReachIn(event, offer),
      ...(live === 'makeLiveCannotTextCloses'
        ? { closes: cannotTextReachIn(event, { ...offer, closed: ALL_CLOSED }) }
        : {}),
    };
  const reach = sampleReach(event, live == null ? null : (WHATSAPP[live] ?? null));

  switch (live) {
    case 'makeLiveOfferEmail':
      return { ...reach, texts: [] };
    case 'makeLiveOfferOne':
      return { ...reach, guests: 1, unreachable: 0, texts: [] };
    case 'makeLiveOfferWaits':
    case 'makeLiveOfferWhatsAppWaits':
      return { ...reach, balance: 0 };
    case 'makeLiveOfferPart':
      return { ...reach, balance: 100 };
    case 'makeLiveOfferNobody':
    case 'makeLiveOfferRefused':
      return { ...reach, unreachable: reach.guests, texts: [] };
    case 'makeLiveCannotSend':
      return { ...reach, maySend: false };
    default:
      return reach;
  }
}

export function reachedOf(reach: Reach): number {
  return reach.guests - reach.unreachable;
}

export interface Credits {
  line: string | null;
  waiting: number;
  whatsAppWaiting?: number;
}

/** A text goes only when its whole cost fits in what is left; the rest wait, in sc-3963's lines. */
export function creditsOf(reach: Reach): Credits {
  const texts = reach.texts.reduce((sum, cost) => sum + cost, 0);
  const whatsApp = reach.whatsApp.reduce((sum, cost) => sum + cost, 0);

  if (whatsApp > 0 && reach.balance >= texts + whatsApp)
    return {
      line: `${liveCounted(usesKey(texts > 0, whatsApp > 0), texts + whatsApp)} ${sayLive.creditsAfter(formatCount(reach.balance - texts - whatsApp))}`,
      waiting: 0,
    };
  if (whatsApp > 0)
    return { line: null, waiting: reach.texts.length, whatsAppWaiting: reach.whatsApp.length };

  let left = reach.balance;
  const going = reach.texts.filter((cost) => {
    if (cost > left) return false;
    left -= cost;
    return true;
  });
  const used = going.reduce((sum, cost) => sum + cost, 0);
  const waiting = reach.texts.length - going.length;

  if (waiting === 0)
    return used === 0
      ? { line: null, waiting: 0 }
      : {
          line: `${liveCounted('textsUse', used)} ${sayLive.creditsAfter(formatCount(left))}`,
          waiting: 0,
        };

  return { line: going.length === 0 ? null : liveCounted('textsUse', used), waiting };
}

export interface HostAsk {
  error: string | null;
  /** What was typed before the answer came back, still in the box. */
  kept?: string;
}

/** sc-22143's 412: somebody else saved first, and the event either still has no host or has one now. */
export type ChangedMeanwhile = 'stillNoHost' | 'nowHosted';

export type Turn =
  | {
      at: 'question';
      making: boolean;
      failed: boolean;
      host: HostAsk | null;
      changed: ChangedMeanwhile | null;
    }
  | { at: 'offer'; sending: boolean; failed: boolean }
  | { at: 'stopped'; why: 'nobody' | 'forbidden' | 'notAvailable' }
  | { at: 'told'; why: 'endPassed' | 'planLimit' | 'changed' }
  | { at: 'closed' };

export interface MakeLive {
  turn: Turn;
  live: boolean;
  toast: 'madeLive' | 'queued' | null;
  soirelyStop?: SoirelyStop;
}

const CLOSED: Turn = { at: 'closed' };
const QUESTION: Turn = {
  at: 'question',
  making: false,
  failed: false,
  host: null,
  changed: null,
};
const ASKS_HOST: Turn = { ...QUESTION, host: { error: null } };
const OFFER: Turn = { at: 'offer', sending: false, failed: false };
const DRAFT = (turn: Turn): MakeLive => ({ turn, live: false, toast: null });
const LIVE_NOW = (turn: Turn): MakeLive => ({ turn, live: true, toast: null });

const STARTS: Record<MakeLiveState, MakeLive> = {
  makeLive: DRAFT(QUESTION),
  makeLiveMaking: DRAFT({ ...QUESTION, making: true }),
  makeLiveNotMade: DRAFT({ ...QUESTION, failed: true }),
  makeLiveHost: DRAFT(ASKS_HOST),
  makeLiveHostBlank: DRAFT({ ...QUESTION, host: { error: makeLiveHostError('', t) } }),
  makeLiveStillNoHost: DRAFT({
    ...QUESTION,
    host: { error: null, kept: KEPT_HOST },
    changed: 'stillNoHost',
  }),
  makeLiveNowHosted: DRAFT({ ...QUESTION, changed: 'nowHosted' }),
  makeLiveChanged: LIVE_NOW({ at: 'told', why: 'changed' }),
  makeLiveCannotSend: DRAFT(QUESTION),
  makeLiveOffer: LIVE_NOW(OFFER),
  makeLiveOfferEmail: LIVE_NOW(OFFER),
  makeLiveOfferOne: LIVE_NOW(OFFER),
  makeLiveOfferWaits: LIVE_NOW(OFFER),
  makeLiveOfferPart: LIVE_NOW(OFFER),
  makeLiveOfferWhatsApp: LIVE_NOW(OFFER),
  makeLiveOfferWhatsAppOnly: LIVE_NOW(OFFER),
  makeLiveOfferWhatsAppWaits: LIVE_NOW(OFFER),
  makeLiveOfferNoEmail: LIVE_NOW(OFFER),
  makeLiveOfferWhatsAppNoEmail: LIVE_NOW(OFFER),
  makeLiveOfferWhatsAppNoEmailEs: LIVE_NOW(OFFER),
  makeLiveOfferWhatsAppNoEmailFr: LIVE_NOW(OFFER),
  makeLiveOfferWhatsAppNoEmailPt: LIVE_NOW(OFFER),
  makeLiveOfferSending: LIVE_NOW({ ...OFFER, sending: true }),
  makeLiveOfferSent: { turn: CLOSED, live: true, toast: 'queued' },
  makeLiveOfferNotYet: LIVE_NOW(CLOSED),
  makeLiveOfferNotSent: LIVE_NOW({ ...OFFER, failed: true }),
  makeLiveOfferMessagesStopped: { ...LIVE_NOW(OFFER), soirelyStop: STOP_SEEN },
  makeLiveOfferNobody: LIVE_NOW({ at: 'stopped', why: 'nobody' }),
  makeLiveOfferRefused: LIVE_NOW({ at: 'stopped', why: 'nobody' }),
  makeLiveOfferForbidden: LIVE_NOW({ at: 'stopped', why: 'forbidden' }),
  makeLiveOfferNotAvailable: LIVE_NOW({ at: 'stopped', why: 'notAvailable' }),
  makeLiveCannotText: LIVE_NOW(OFFER),
  makeLiveCannotTextOne: LIVE_NOW(OFFER),
  makeLiveCannotTextNobody: LIVE_NOW({ at: 'stopped', why: 'nobody' }),
  makeLiveCannotTextMixed: LIVE_NOW({ at: 'stopped', why: 'nobody' }),
  makeLiveCannotTextCloses: LIVE_NOW(OFFER),
  makeLiveEndPassed: DRAFT({ at: 'told', why: 'endPassed' }),
  makeLivePlanLimit: DRAFT({ at: 'told', why: 'planLimit' }),
  makeLiveNoOffer: DRAFT(QUESTION),
  madeLive: { turn: CLOSED, live: true, toast: 'madeLive' },
};

export function makeLiveStart(state: string | null): MakeLive {
  const live = makeLiveStateOf(state);

  return live == null ? DRAFT(CLOSED) : STARTS[live];
}

export type LiveAction =
  | { type: 'open'; asksHost: boolean }
  | { type: 'confirm'; hostError: string | null }
  | { type: 'typed' }
  | { type: 'made' }
  | { type: 'keep' }
  | { type: 'send' }
  | { type: 'sent' }
  | { type: 'toastClosed' };

/** The demo's answers always come back yes; a press while one is out does nothing; nothing puts it back to Draft. */
export function reduceMakeLive(s: MakeLive, action: LiveAction, reach: Reach): MakeLive {
  const { turn } = s;

  switch (action.type) {
    case 'open':
      return turn.at === 'closed' && !s.live
        ? { ...s, turn: action.asksHost ? ASKS_HOST : QUESTION, toast: null }
        : s;
    case 'confirm':
      if (turn.at !== 'question' || turn.making) return s;
      if (turn.host != null && action.hostError != null)
        return { ...s, turn: { ...turn, host: { error: action.hostError } } };
      return { ...s, turn: { ...turn, making: true, failed: false, changed: null } };
    case 'typed':
      return turn.at === 'question' && turn.host?.error != null
        ? { ...s, turn: { ...turn, host: { error: null } } }
        : s;
    case 'made':
      if (turn.at !== 'question' || !turn.making) return s;
      if (reach.guests === 0 || !reach.maySend)
        return { turn: CLOSED, live: true, toast: 'madeLive' };
      if (reachedOf(reach) === 0) return LIVE_NOW({ at: 'stopped', why: 'nobody' });
      return LIVE_NOW(OFFER);
    case 'keep':
      if (turn.at === 'question' && turn.making) return s;
      if (turn.at === 'offer' && turn.sending) return s;
      return { ...s, turn: CLOSED, toast: null };
    case 'send':
      if (turn.at !== 'offer' || turn.sending) return s;
      if (s.soirelyStop != null && onSendPress(s.soirelyStop) === 'refuse')
        return { ...s, soirelyStop: refusedNow(s.soirelyStop) };
      return { ...s, turn: { ...turn, sending: true, failed: false } };
    case 'sent':
      if (turn.at !== 'offer' || !turn.sending) return s;
      return reach.closes != null && reachedOf(reach.closes) === 0
        ? LIVE_NOW({ at: 'stopped', why: 'nobody' })
        : { ...s, turn: CLOSED, toast: 'queued' };
    case 'toastClosed':
      return { ...s, toast: null };
  }
}

export interface LiveAlert {
  turn: Exclude<Turn['at'], 'closed'>;
  title: string;
  line: string;
  alert: boolean;
  failed: string | null;
  reason: string | null;
  later: string | null;
  credits: Credits;
  failedLast: string | null;
  host: HostAsk | null;
  /** Who hosts it now, one per line, when somebody else gave it a host meanwhile. */
  hostsNow: readonly string[] | null;
  keep: { label: string; off: boolean };
  confirm: AskConfirm | null;
}

const NO_CREDITS: Credits = { line: null, waiting: 0 };
const PLAIN = {
  alert: false,
  failed: null,
  reason: null,
  later: null,
  credits: NO_CREDITS,
  failedLast: null,
  host: null,
  hostsNow: null,
} as const;

const CHANGED_WORDS: Record<ChangedMeanwhile, string> = {
  stillNoHost: W.changedElsewhere,
  nowHosted: LIVE.notSavedChanged,
};

function toldWords(why: 'endPassed' | 'planLimit' | 'changed'): { title: string; line: string } {
  switch (why) {
    case 'endPassed':
      return { title: LIVE.notMadeLive, line: W.endPassed };
    case 'planLimit':
      return {
        title: sayLive.planLimit(PLAN_LIMIT.plan, PLAN_LIMIT.count),
        line: LIVE.planLimitStays,
      };
    case 'changed':
      return { title: LIVE.changedTitle, line: LIVE.nowLive };
  }
}

export function liveAlertOf(
  turn: Turn,
  reach: Reach,
  name: string,
  hosts: readonly string[] = [],
): LiveAlert | null {
  const close = { label: LIVE.close, off: false };

  switch (turn.at) {
    case 'closed':
      return null;
    case 'question':
      return {
        ...PLAIN,
        turn: 'question',
        title: sayLive.confirmTitle(name),
        line: LIVE.confirmLine,
        failed: turn.failed
          ? LIVE.failed
          : turn.changed == null
            ? null
            : CHANGED_WORDS[turn.changed],
        host: turn.host,
        hostsNow: turn.changed === 'nowHosted' ? hosts : null,
        keep: { label: LIVE.notYet, off: turn.making },
        confirm: {
          label: LIVE.makeLive,
          busy: turn.making ? LIVE.making : undefined,
          busyWords: LIVE.making,
        },
      };
    case 'offer':
      return {
        ...PLAIN,
        turn: 'offer',
        title: liveCounted('offerTitle', reach.guests),
        line: sayLive.isLive(name),
        later: liveCounted('later', reach.guests),
        credits: creditsOf(reach),
        failedLast: turn.failed ? LIVE.notSent : null,
        keep: { label: LIVE.notYet, off: turn.sending },
        confirm: {
          label: liveCounted('send', reach.guests),
          busy: turn.sending ? LIVE.sending : undefined,
          busyWords: LIVE.sending,
        },
      };
    case 'stopped':
      return {
        ...PLAIN,
        turn: 'stopped',
        title: liveCounted('cannotTitle', reach.guests),
        line: sayLive.isLive(name),
        reason: stoppedReason(turn.why, reach),
        later: turn.why === 'nobody' ? liveCounted('later', reach.guests) : null,
        keep: close,
        confirm: null,
      };
    case 'told':
      return {
        ...PLAIN,
        turn: 'told',
        ...toldWords(turn.why),
        alert: true,
        keep: close,
        confirm: turn.why === 'endPassed' ? { label: W.changeDates } : null,
      };
  }
}

export function liveToastOf(s: MakeLive, reach: Reach): string | null {
  if (s.toast === 'madeLive') return LIVE.madeLive;

  return s.toast === 'queued' ? liveCounted('queued', reachedOf(reach)) : null;
}

/** The Invitation conversation the toast's Messages opens: Messaging B's, on the wedding. */
export const INVITATION_HREF = '/demo/events/evt-wed-4?area=messages&state=invited';

export const MAKING_MS = 900;
export const SENDING_MS = 900;

/** Who a text reaches as the alert stands: once Send them is refused, as Soirely counted it then (sc-201616). */
export function routesIn(turn: Turn, reach: Reach): Routes | null {
  if (turn.at === 'offer') return reach.routes ?? null;

  return turn.at === 'stopped' && turn.why === 'nobody'
    ? ((reach.closes ?? reach).routes ?? null)
    : null;
}

function stoppedReason(why: 'nobody' | 'forbidden' | 'notAvailable', reach: Reach): string {
  if (why === 'forbidden') return LIVE.forbidden;
  if (why === 'notAvailable') return MW.sendRefusedDeleted;

  return (reach.closes ?? reach).routes?.onlyEmailHelps === true
    ? CTW.noneReached(reach.guests)
    : liveCounted('nobody', reach.guests);
}
