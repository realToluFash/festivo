import {
  compareGuestNames,
  formatEventClock,
  guestMessageLanguage,
  hostsLine,
  listFormat,
  resolvedInstant,
  wallDay,
  addDays,
  zoneOffsets,
} from '@soirely/domain';

import type { Channel } from '../writeToGuests/writeRules.ts';
import { channelsTo } from './automaticPaid.ts';
import {
  type Due,
  type Guest,
  type Message,
  type Send,
  type Setup,
  aheadOf,
  eventDay,
} from './automaticRules.ts';
import { type Language, type Speech, sendWord, speechIn, story } from './automaticWords.ts';

export type Previewed =
  | {
      kind: 'guest';
      guest: Guest;
      language: Language;
      dues: readonly Due[];
      channels: readonly Channel[];
    }
  | { kind: 'example'; why: 'noSend' | 'nobody'; language: Language };

const byNameThenId = (a: Send, b: Send): number =>
  compareGuestNames({ name: a.guest.name }, { name: b.guest.name }) ||
  (a.guest.id < b.guest.id ? -1 : 1);

export function previewOf(setup: Setup, message: Message): Previewed {
  const points = aheadOf(setup, message);
  const { language } = setup.event;
  for (const { sends } of points)
    for (const { guest, dues } of [...sends].sort(byNameThenId)) {
      const channels = channelsTo(setup, message, guest);
      if (channels.length > 0)
        return { kind: 'guest', guest, dues, channels, language: languageFor(guest, language) };
    }

  return { kind: 'example', why: points.length === 0 ? 'noSend' : 'nobody', language };
}

const languageFor = (guest: Guest, event: Language): Language =>
  guestMessageLanguage({ chosen: null, host: guest.language, organisation: event }) as Language;

export function tabsOf(previewed: Previewed): readonly Channel[] {
  return previewed.kind === 'guest' && previewed.channels.length > 1 ? previewed.channels : [];
}

export function channelIn(previewed: Previewed, wanted: Channel | null): Channel {
  if (previewed.kind === 'example') return 'email';

  return previewed.channels.find((one) => one === wanted) ?? previewed.channels[0] ?? 'email';
}

export interface Facts {
  name: string;
  hosts: readonly string[];
  venue: string;
  table: string | null;
}

export interface Rendered {
  channel: Channel;
  subject: string | null;
  greeting: string | null;
  body: string;
  items: readonly string[];
  details: readonly { word: string; value: string }[];
  buttons: readonly string[];
  footer: string | null;
  stop: string | null;
}

const PLAIN: readonly (readonly [RegExp, string])[] = [
  [/[\u2018\u2019\u201a\u201b\u2032\u2039\u203a]/gu, "'"],
  [/[\u201c\u201d\u201e\u201f\u2033\u00ab\u00bb]/gu, '"'],
  [/[\u2010-\u2015\u2212]/gu, '-'],
  [/\u2026/gu, '...'],
  [/[\u00a0\u2009\u202f]/gu, ' '],
];

/** As the API fills a text, so that it stays in the characters a text is charged by. */
export function plainPunctuation(value: string): string {
  return PLAIN.reduce((text, [from, to]) => text.replace(from, to), value);
}

const dayWords = ({ locale }: Speech, day: string): string =>
  new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00Z`),
  );

function picksClose(setup: Setup): string | null {
  const today = wallDay(setup.now, setup.event.zone);
  const closes = setup.courses.flatMap((close) => close ?? setup.replyBy ?? []);

  return closes.filter((close) => close >= today).sort()[0] ?? null;
}

const asked = (dues: readonly Due[]): Due[] => [
  ...new Set(dues.map((due) => (due === 'requested' ? 'notSure' : due))),
];

/** Without a reply-by date the reply reminder has no date to name, so the example is the follow-up that goes without one. */
const exampleDues = (setup: Setup): Due[] => [setup.replyBy == null ? 'notSure' : 'reply'];

const EMAIL_ITEM = {
  reply: 'manyReply',
  notSure: 'manyNotSure',
  requested: 'manyNotSure',
  names: 'manyNames',
  meals: 'manyMeals',
} as const;
const TEXT_ITEM = {
  reply: 'itemReply',
  notSure: 'itemReply',
  requested: 'itemReply',
  names: 'itemNames',
  meals: 'itemMeals',
} as const;
const CHAT_ITEM = {
  reply: 'chatItemReply',
  notSure: 'chatItemNotSure',
  requested: 'chatItemNotSure',
  names: 'chatItemNames',
  meals: 'chatItemMeals',
} as const;

const BLANK = {
  subject: null,
  greeting: null,
  items: [],
  details: [],
  buttons: [],
  footer: null,
  stop: null,
};

/** What this channel brings the guest, in the guest's language: read-only, with no link and no code. */
export function renderedFor(
  setup: Setup,
  message: Message,
  previewed: Previewed,
  channel: Channel,
  facts: Facts,
): Rendered {
  const speech = speechIn(previewed.language);
  const { t, locale } = speech;
  const dues = previewed.kind === 'guest' ? asked(previewed.dues) : exampleDues(setup);
  const closes = picksClose(setup);
  const values = {
    event: facts.name,
    hosts: hostsLine(facts.hosts, locale),
    venue: facts.venue,
    greeting:
      previewed.kind === 'guest'
        ? (previewed.guest.greetAs ?? previewed.guest.name)
        : story(t, 'sampleName'),
    date: dayWords(speech, eventDay(setup)),
    time: formatEventClock(setup.event.startsAt, setup.event.zone, locale),
    replyBy: setup.replyBy == null ? '' : dayWords(speech, setup.replyBy),
    picksClose: closes == null ? '' : dayWords(speech, closes),
  };
  if (channel === 'email')
    return message === 'before'
      ? beforeEmail(speech, values, facts.table)
      : reminderEmail(speech, values, dues, setup.replyBy != null);
  if (channel === 'whatsapp')
    return message === 'before'
      ? {
          ...BLANK,
          channel,
          body: sendWord(t, 'beforeChat', values),
          buttons: [sendWord(t, 'myPage')],
        }
      : reminderChat(speech, values, dues, setup.templates.answers);
  const plain = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, plainPunctuation(value)]),
  );

  return {
    ...BLANK,
    channel,
    body:
      message === 'before'
        ? sendWord(t, 'beforeText', plain)
        : reminderText(speech, plain, dues, setup.replyBy != null),
    stop: setup.textTakesStop ? sendWord(t, 'textStop') : null,
  };
}

type Values = Readonly<Record<string, string>>;

function reminderEmail(
  { t }: Speech,
  values: Values,
  dues: readonly Due[],
  dated: boolean,
): Rendered {
  const [only, ...rest] = dues;
  const shared = {
    ...BLANK,
    channel: 'email' as const,
    greeting: sendWord(t, 'dear', values),
    buttons: emailButtons(dues).map((key) => sendWord(t, key)),
    footer: sendWord(t, 'footer', values),
  };
  if (only == null || rest.length > 0)
    return {
      ...shared,
      subject: sendWord(t, 'manySubject', values),
      body: sendWord(t, 'manyBody', values),
      items: dues.map((due) => sendWord(t, EMAIL_ITEM[due], values)),
    };
  const of = only === 'requested' ? 'notSure' : only;

  return {
    ...shared,
    subject: sendWord(t, `${of}Subject`, values),
    body: sendWord(t, of === 'notSure' && !dated ? 'notSureBodyNoDate' : `${of}Body`, values),
  };
}

function emailButtons(dues: readonly Due[]) {
  if (dues.includes('reply')) return ['yes', 'no', 'maybe'] as const;
  if (dues.includes('notSure')) return ['yes', 'no'] as const;
  if (dues.length === 1 && dues[0] === 'meals') return ['mealsButton'] as const;
  if (dues.length === 1 && dues[0] === 'names') return ['namesButton'] as const;

  return ['open'] as const;
}

function beforeEmail({ t }: Speech, values: Values, table: string | null): Rendered {
  return {
    ...BLANK,
    channel: 'email',
    subject: sendWord(t, 'beforeSubject', values),
    greeting: sendWord(t, 'dear', values),
    body: sendWord(t, 'beforeOpening', values),
    details: [
      { word: sendWord(t, 'when'), value: sendWord(t, 'whenValue', values) },
      { word: sendWord(t, 'where'), value: values.venue ?? '' },
      ...(table == null ? [] : [{ word: sendWord(t, 'table'), value: table }]),
    ],
    buttons: [sendWord(t, 'showCode')],
  };
}

function reminderChat(
  { t, locale }: Speech,
  values: Values,
  dues: readonly Due[],
  answers: boolean,
): Rendered {
  const alone = dues.length === 1 ? dues[0] : null;
  if (answers && (alone === 'reply' || alone === 'notSure')) {
    const reply = alone === 'reply';
    const keys = reply
      ? (['chatYes', 'chatNo', 'chatMaybe'] as const)
      : (['chatYes', 'chatNo'] as const);

    return {
      ...BLANK,
      channel: 'whatsapp',
      body: sendWord(t, reply ? 'chatNoReply' : 'chatNotSure', values),
      buttons: keys.map((key) => sendWord(t, key)),
    };
  }
  const list = joined(
    locale,
    dues.map((due) => sendWord(t, CHAT_ITEM[due])),
  );

  return {
    ...BLANK,
    channel: 'whatsapp',
    body: sendWord(t, 'chatPage', { ...values, list }),
    buttons: [sendWord(t, 'chatOpen')],
  };
}

function reminderText(
  { t, locale }: Speech,
  values: Values,
  dues: readonly Due[],
  dated: boolean,
): string {
  const alone = dues.length === 1 ? dues[0] : null;
  if (alone === 'reply' && dated) return sendWord(t, 'textReply', values);
  if (alone === 'notSure') return sendWord(t, dated ? 'textNotSure' : 'textNotSureNoDate', values);
  const items = [...new Set(dues.map((due) => sendWord(t, TEXT_ITEM[due])))];

  return sendWord(t, 'textMany', { ...values, list: joined(locale, items) });
}

const joined = (locale: string, items: readonly string[]): string =>
  listFormat(locale, { style: 'long', type: 'conjunction' }).format(items);

export const TEXT_OPENS = 9;
export const TEXT_CLOSES = 20;

export interface Confirmed {
  at: string;
  email: boolean;
  text: boolean;
  /** Every zone the guest may be in. */
  zones: readonly string[];
  /** When credits cover the text; null while nothing covers it. */
  creditsFrom: string | null;
}

export interface LateSends {
  email: number | null;
  text: { goes: number } | { expires: number } | null;
}

/** For a guest who says Coming once the day before's send has gone, and before the event starts. */
export function lateSends(event: Setup['event'], confirmed: Confirmed): LateSends {
  const at = Date.parse(confirmed.at);
  const starts = Date.parse(event.startsAt);
  const scheduled = resolvedInstant(
    addDays(wallDay(event.startsAt, event.zone), -1),
    '10:00',
    event.zone,
  );
  if (scheduled == null || at < scheduled || at >= starts) return { email: null, text: null };
  const expires = starts - 1000;
  const covered = confirmed.creditsFrom == null ? null : Date.parse(confirmed.creditsFrom);
  const goes = covered == null ? null : firstInWindow(Math.max(at, covered), confirmed.zones);

  return {
    email: confirmed.email ? at : null,
    text: !confirmed.text ? null : goes != null && goes < expires ? { goes } : { expires },
  };
}

function firstInWindow(from: number, zones: readonly string[]): number {
  let at = from;
  for (let moved = true; moved;) {
    moved = false;
    for (const zone of zones) {
      const opening = nextOpening(at, zone);
      if (opening === at) continue;
      at = opening;
      moved = true;
    }
  }

  return at;
}

function nextOpening(at: number, zone: string): number {
  const hour = new Date(at + (zoneOffsets(zone)?.(at) ?? 0)).getUTCHours();
  if (hour >= TEXT_OPENS && hour < TEXT_CLOSES) return at;
  const today = wallDay(new Date(at), zone);
  const day = hour >= TEXT_CLOSES ? addDays(today, 1) : today;

  return resolvedInstant(day, `0${TEXT_OPENS}:00`, zone) ?? at;
}

export interface Load {
  key: string;
  status: 'loading' | 'ready' | 'failed';
}

export const asksFor = (key: string): Load => ({ key, status: 'loading' });

/** An answer for another event, message or try is dropped. */
export function arrived(load: Load, key: string, ok: boolean): Load {
  return load.key === key && load.status === 'loading'
    ? { key, status: ok ? 'ready' : 'failed' }
    : load;
}
