import { callingCode, phoneE164 } from '@soirely/domain';

import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import {
  CUE_ORGANISATION,
  type CueLang,
  type CueStateName,
  type CueWorld,
  ownerKey,
} from './cueLinks.ts';
import { demoWords } from './demoWords.ts';
import { type Mark, LIVE_MARKS, liveStarts } from './guestProgramme.ts';
import { numberLine, sampleFields } from './rules.ts';
import type { DemoLink } from './settings.ts';

export const TEXT_AHEAD_MINUTES = 10;
export const CODES_A_DAY = 5;
export const CODES_A_LINK = 10;

export type Channel = 'whatsapp' | 'sms';

/** A sample of sc-750's per-country setting: these countries are SMS only, every other puts WhatsApp first. */
const SMS_ONLY: ReadonlySet<string> = new Set(['US', 'CA']);

export function channelOf(country: string): Channel {
  return SMS_ONLY.has(country) ? 'sms' : 'whatsapp';
}

export interface Upcoming {
  title: string;
  /** The expected start, not rounded: {n} is counted from it, never from the page's 5 minutes. */
  start: string;
}

export function upcomingOf(world: CueWorld, key: string): Upcoming[] {
  const skipped = new Set(world.skipped);
  const starts = world.started
    ? liveStarts(
        world.items.filter((one) => !skipped.has(one.id)),
        { at: world.at, marks: world.marks },
      )
    : new Map<string, string>();

  return world.items
    .filter(
      (one) =>
        one.owner != null &&
        ownerKey(one.owner) === key &&
        !skipped.has(one.id) &&
        !startedBy(world.marks[one.id], world.at),
    )
    .map((one) => ({ title: one.title, start: starts.get(one.id) ?? one.starts }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

function startedBy(mark: Mark | undefined, at: string): boolean {
  return mark != null && mark.started <= at;
}

const MINUTE = 60_000;

function msOf(wall: string): number {
  return Date.parse(`${wall}Z`);
}

/** {n}: from now to the expected start, rounded up to a whole minute and never under 1. */
export function minutesUntil(at: string, start: string): number {
  return Math.max(1, Math.ceil((msOf(start) - msOf(at)) / MINUTE));
}

function farEnough(at: string, start: string): boolean {
  return msOf(start) - msOf(at) > TEXT_AHEAD_MINUTES * MINUTE;
}

export type TextLine = { kind: 'gone' } | { kind: 'offer' } | { kind: 'soon'; n: number };

/** The card's line while texts are off: offered while one cue is over 10 minutes away, gone with none left to start. */
export function textLine(upcoming: readonly Upcoming[], at: string): TextLine {
  const first = upcoming[0];

  if (first == null) return { kind: 'gone' };
  if (upcoming.some((one) => farEnough(at, one.start))) return { kind: 'offer' };

  return { kind: 'soon', n: minutesUntil(at, first.start) };
}

export interface NoText {
  title: string;
  n: number;
}

export function tooCloseAt(upcoming: readonly Upcoming[], at: string): NoText[] {
  return upcoming
    .filter((one) => !farEnough(at, one.start))
    .map((one) => ({ title: one.title, n: minutesUntil(at, one.start) }));
}

export function maskedNumber(e164: string, typedIn = ''): string {
  const country = sampleFields(e164)?.country ?? typedIn;

  return `${callingCode(country) ?? ''}\u00a0••••\u00a0${e164.slice(-4)}`.trim();
}

/** sc-62's form checks through its own `numberLine`; a number they pass is parsed only then, null when it can't be. */
export function numberCheck(
  typed: string,
  country: string,
): { line: string | null; e164: string | null } {
  const line = numberLine(typed, country, false);

  return { line, e164: line == null ? phoneE164(typed, country) : null };
}

/** Both caps count every code for the link; when both apply, the link's own cap is the one said. */
export function capRefusal(today: number, ever: number): 'link' | 'today' | null {
  if (ever >= CODES_A_LINK) return 'link';
  if (today >= CODES_A_DAY) return 'today';

  return null;
}

export type Answer =
  'ok' | 'suppressed' | 'country' | 'unreachable' | 'credits' | 'expired' | 'noAnswer';

export const ANSWERS: readonly { value: Answer; name: string }[] = [
  { value: 'ok', name: 'As asked' },
  { value: 'suppressed', name: 'The number stopped texts (Send code)' },
  { value: 'country', name: 'No SMS price for the number’s country (Send code)' },
  { value: 'unreachable', name: 'Neither channel reaches the number (Send code)' },
  { value: 'credits', name: 'The credits can’t cover the texts' },
  { value: 'expired', name: 'The code has expired (Turn on texts)' },
  { value: 'noAnswer', name: 'No answer within 15 seconds, or a 5xx' },
];

const HOST = CUE_ORGANISATION;

/** The board's English; `[en]` owns it and the developer adds es, fr and pt with the product. */
export const TEXT_ME_WORDS = {
  offer: 'Text me 10 minutes before I’m on',
  textMe: 'Text me',
  soon: (n: number) =>
    n === 1 ? 'You’re on in about 1 minute' : `You’re on in about ${n} minutes`,
  number: 'Mobile number',
  country: 'Country',
  channel: (channel: Channel) =>
    channel === 'whatsapp'
      ? `We’ll send the code by WhatsApp, or by text if WhatsApp can’t reach this number. Your texts come the same way, from ${HOST}.`
      : `We’ll send the code and your texts by text message, from ${HOST}.`,
  sendCode: 'Send code',
  sending: 'Sending…',
  notNow: 'Not now',
  suppressed: `This number stopped texts from ${HOST}. Text START to the number they came from to allow them again.`,
  noCountryPrice: 'Texts cannot be sent to this country. Keep this screen open.',
  today: 'Too many codes for this link today.',
  link: `Too many codes for this link. Ask ${HOST} for a new link.`,
  unreachable: (number: string) => `We couldn’t reach ${number}. Check the number.`,
  changeIt: 'Change it',
  sent: (channel: Channel, number: string) =>
    channel === 'whatsapp'
      ? `We sent a code by WhatsApp to ${number}.`
      : `We texted a code to ${number}.`,
  codeLabel: (channel: Channel) =>
    channel === 'whatsapp' ? 'Code from WhatsApp' : 'Code from the text',
  codeFrom: (channel: Channel) => (channel === 'whatsapp' ? 'WhatsApp' : 'the text'),
  turnOn: 'Turn on texts',
  useNumber: 'Use this number',
  checking: 'Checking…',
  wrong: 'That code does not match. Check the newest message and try again.',
  expired: 'Send a new one and use the code in the newest message.',
  sendNew: 'Send a new code',
  wrongNumber: 'Wrong number?',
  textsOn: 'Texts on',
  onLine: (number: string) => `We’ll text ${number} about 10 minutes before each cue.`,
  onSaid: (number: string) => `Texts on. We’ll text ${number} about 10 minutes before each cue.`,
  tooClose: (one: NoText) =>
    one.n === 1
      ? `${one.title} is in about 1 minute, so there’s no text for it.`
      : `${one.title} is in about ${one.n} minutes, so there’s no text for it.`,
  noCredits: (title: string) => `There’s no text for ${title}: the credits have run out.`,
  waiting: (title: string) => `The text for ${title} is waiting for credits, so it may not arrive.`,
  funded: (title: string) => `The text for ${title} is no longer waiting for credits.`,
  changeNumber: 'Change number',
  stopTexts: 'Stop texts',
  stopping: 'Stopping…',
  kept: (number: string) => `Your texts can’t move to this number. They stay on ${number}.`,
  keep: (number: string) => `Keep ${number}`,
  stopped: 'Texts stopped.',
  cantSend: 'Texts can’t be sent tonight. Keep this screen open.',
  offline: 'This needs a connection. Nothing was sent.',
  noAnswer: 'Soirely didn’t answer. Nothing changed. Try again.',
  preview: 'Preview: this button does nothing here.',
} as const;

type OnWord =
  | 'offer'
  | 'textMe'
  | 'textsOn'
  | 'onLine'
  | 'tooClose'
  | 'noCredits'
  | 'waiting'
  | 'funded'
  | 'changeNumber'
  | 'stopTexts'
  | 'stopping'
  | 'stopped'
  | 'offline'
  | 'noAnswer';

/** The words of the card with texts on, and of Off after Stop texts; the steps between are the board's English. */
export type OnWords = {
  [K in OnWord]: (typeof TEXT_ME_WORDS)[K] extends (...args: infer A) => string
    ? (...args: A) => string
    : string;
};

/** The shipped words come from the locale files, never retyped; only sc-201663's two lines are new. */
function onWordsOf(
  locale: CueLang,
  { cueTexts }: typeof es | typeof fr | typeof pt,
  added: Pick<OnWords, 'waiting' | 'funded'>,
): OnWords {
  const { filled, many } = demoWords(cueTexts, { locale });

  return {
    offer: cueTexts.offer,
    textMe: cueTexts.textMe,
    textsOn: cueTexts.textsOn,
    onLine: (number) => filled(cueTexts.onLine, { number }),
    tooClose: ({ title, n }) => many('tooClose', n, { title }),
    noCredits: (title) => filled(cueTexts.noCredits, { title }),
    changeNumber: cueTexts.changeNumber,
    stopTexts: cueTexts.stopTexts,
    stopping: cueTexts.stopping,
    stopped: cueTexts.stopped,
    offline: cueTexts.offline,
    noAnswer: cueTexts.noAnswer,
    ...added,
  };
}

export const ON_WORDS: Record<CueLang, OnWords> = {
  en: TEXT_ME_WORDS,
  es: onWordsOf('es', es, {
    waiting: (title) =>
      `El aviso para ${title} está a la espera de créditos y puede que no llegue.`,
    funded: (title) => `El aviso para ${title} ya no está a la espera de créditos.`,
  }),
  fr: onWordsOf('fr', fr, {
    waiting: (title) =>
      `Le message pour ${title} est en attente de crédits et risque de ne pas arriver.`,
    funded: (title) => `Le message pour ${title} n’est plus en attente de crédits.`,
  }),
  pt: onWordsOf('pt', pt, {
    waiting: (title) => `O aviso para ${title} está à espera de créditos e pode não chegar.`,
    funded: (title) => `O aviso para ${title} já não está à espera de créditos.`,
  }),
};

/** One announcement for every cue ahead whose text started or stopped waiting, in running order. */
export function waitingSaid(
  was: readonly string[],
  now: readonly string[],
  ahead: readonly string[],
  words: OnWords,
): string {
  return ahead
    .filter((title) => was.includes(title) !== now.includes(title))
    .map((title) => (now.includes(title) ? words.waiting(title) : words.funded(title)))
    .join(' ');
}

export type Step =
  'off' | 'entering' | 'code' | 'unreachable' | 'kept' | 'cantSend' | 'stopped' | 'on';

export type Refusal = 'suppressed' | 'country' | 'today' | 'link';

export type CodeOpening = 'blank' | 'short' | 'wrong' | 'right' | 'expired' | 'exhausted';

export interface CardStart {
  step: Step;
  /** The number texts are on, kept through Change number until the new code is entered. */
  on?: {
    e164: string;
    channel: Channel;
    noText: readonly NoText[];
    noCredits: readonly string[];
    /** The cues whose text lost its credits to a refund or a reversal, and can still get others (sc-201663). */
    waiting: readonly string[];
  };
  changing?: boolean;
  stoppedInForm?: boolean;
  country?: string;
  typed?: string;
  check?: boolean;
  refusal?: Refusal;
  pending?: string;
  opening?: CodeOpening;
  codesToday?: number;
  codesEver?: number;
  press?: 'offline' | 'noAnswer';
}

export interface TextMeState {
  name: string;
  cue: CueStateName;
  at?: string;
  marks?: Readonly<Record<string, Mark>>;
  card: CardStart;
}

export const TEXT_COUNTRY = 'GB';
const TYPED = '07700 900142';
const NUMBER = '+447700900142';
const NEW_NUMBER = '+447700900677';

const ON = { e164: NUMBER, channel: 'whatsapp' as const, noText: [], noCredits: [], waiting: [] };

const DINNER_RUNNING: Readonly<Record<string, Mark>> = {
  ...LIVE_MARKS,
  entrance: { started: '2026-11-06T17:24', ended: '2026-11-06T17:41' },
  dinner: { started: '2026-11-06T17:41' },
};

function state(name: string, card: CardStart, over: Partial<TextMeState> = {}): TextMeState {
  return { name, cue: 'running', card, ...over };
}

export const TEXT_ME_STATES = {
  off: state('1 Off: Text me 10 minutes before I’m on', { step: 'off' }),
  soon: state(
    '2 Too close: You’re on in about {n} minutes, nothing offered',
    { step: 'off' },
    { marks: DINNER_RUNNING, at: '2026-11-06T19:08' },
  ),
  lastRuns: state(
    '2b The owner’s last cue is running: the line is gone',
    { step: 'off' },
    { cue: 'runningNote' },
  ),
  entering: state(
    '3 Entering, the country picker on the United Kingdom, the organisation’s country',
    {
      step: 'entering',
    },
  ),
  blank: state('3 Entering: Send code with the number blank', {
    step: 'entering',
    check: true,
  }),
  short: state('3 Entering: too short for the United Kingdom', {
    step: 'entering',
    typed: '07700 9',
    check: true,
  }),
  long: state('3 Entering: too long for the United Kingdom', {
    step: 'entering',
    typed: '07700 900142 999999',
    check: true,
  }),
  sms: state('3 Entering in an SMS-only country (United States): the channel line', {
    step: 'entering',
    country: 'US',
  }),
  suppressed: state('4a Refused: the number stopped texts, text START to undo', {
    step: 'entering',
    typed: TYPED,
    refusal: 'suppressed',
  }),
  today: state('4b Refused: a sixth code for this link in 24 hours', {
    step: 'entering',
    typed: TYPED,
    refusal: 'today',
    codesToday: 5,
    codesEver: 5,
  }),
  unreachable: state('4c Neither channel could deliver the code, with Change it', {
    step: 'unreachable',
    typed: TYPED,
    pending: NUMBER,
  }),
  link: state('4d Refused: an eleventh code for this link, ask Ire Events', {
    step: 'entering',
    typed: TYPED,
    refusal: 'link',
    codesToday: 5,
    codesEver: 10,
  }),
  country: state('4e Refused: no SMS price for the number’s country, Keep this screen open', {
    step: 'entering',
    typed: TYPED,
    refusal: 'country',
  }),
  code: state('5 Code: sent by WhatsApp, Send a new code counting down', {
    step: 'code',
    typed: TYPED,
    pending: NUMBER,
  }),
  codeShort: state('5 Code: Turn on texts with 4 digits', {
    step: 'code',
    typed: TYPED,
    pending: NUMBER,
    opening: 'short',
  }),
  codeWrong: state('5 Code: the wrong code', {
    step: 'code',
    typed: TYPED,
    pending: NUMBER,
    opening: 'wrong',
  }),
  codeExpired: state('5 Code: expired', {
    step: 'code',
    typed: TYPED,
    pending: NUMBER,
    opening: 'expired',
  }),
  codeExhausted: state('5 Code: too many wrong tries', {
    step: 'code',
    typed: TYPED,
    pending: NUMBER,
    opening: 'exhausted',
  }),
  on: state('6 On: We’ll text +44 •••• 0142, Change number, Stop texts', { step: 'on', on: ON }),
  onTooClose: state(
    '6b On, with the next cue too close for a text',
    {
      step: 'on',
      on: { ...ON, noText: [{ title: 'Grand entrance', n: 5 }] },
    },
    { cue: 'next' },
  ),
  onNoCredits: state('6c On, with no text for a later cue: the credits have run out', {
    step: 'on',
    on: { ...ON, noCredits: ['First dance'] },
  }),
  onWaiting: state('6d On, with the text for Speeches waiting for credits a refund took back', {
    step: 'on',
    on: { ...ON, waiting: ['Speeches'] },
  }),
  onWaitingDue: state(
    '6e On, with the text for Speeches due and still waiting for credits, 7 minutes before it',
    { step: 'on', on: { ...ON, waiting: ['Speeches'] } },
    { marks: DINNER_RUNNING, at: '2026-11-06T19:08' },
  ),
  onWaitingBoth: state(
    '6f On, two days before the event, with the text for each cue waiting for credits',
    { step: 'on', on: { ...ON, waiting: ['Grand entrance', 'Speeches'] } },
    { cue: 'before' },
  ),
  change: state('7a Change number: entering, the current number kept', {
    step: 'entering',
    on: ON,
    changing: true,
  }),
  changeCode: state('7b Change number: the new number’s code', {
    step: 'code',
    on: ON,
    changing: true,
    typed: '07700 900677',
    pending: NEW_NUMBER,
  }),
  kept: state('7c Change number refused for credits: Keep +44 •••• 0142', {
    step: 'kept',
    on: ON,
    changing: true,
  }),
  changeCountry: state('7d Change number refused: no SMS price for the new number’s country', {
    step: 'entering',
    on: ON,
    changing: true,
    typed: TYPED,
    refusal: 'country',
  }),
  changeStopped: state(
    '7e Change number: a STOP from +44 •••• 0142 while the new number is typed',
    { step: 'entering', stoppedInForm: true, typed: '07700 9006' },
  ),
  changeCodeStopped: state(
    '7f Change number: a STOP from +44 •••• 0142 after the new number’s code was sent',
    { step: 'code', stoppedInForm: true, typed: '07700 900677', pending: NEW_NUMBER },
  ),
  changeStoppedCredits: state(
    '7g Change number: after that STOP, the credits can’t cover the new number’s texts',
    { step: 'cantSend', stoppedInForm: true },
  ),
  stopped: state('8 Stopped: Texts stopped., Text me again', { step: 'stopped' }),
  cantSend: state('9 Can’t send, texts off: in place of Text me', { step: 'cantSend' }),
  offline: state(
    'Offline: Send code says it needs a connection, what was typed kept',
    { step: 'entering', typed: TYPED, press: 'offline' },
    { cue: 'offline' },
  ),
  offlineStop: state(
    'Offline: Stop texts says it needs a connection, texts still on',
    { step: 'on', on: ON, press: 'offline' },
    { cue: 'offline' },
  ),
  offlineCode: state(
    'Offline: Turn on texts says it needs a connection, the code kept',
    { step: 'code', typed: TYPED, pending: NUMBER, opening: 'right', press: 'offline' },
    { cue: 'offline' },
  ),
  noAnswer: state('No answer from the server: Send code says try again', {
    step: 'entering',
    typed: TYPED,
    press: 'noAnswer',
  }),
  noAnswerCode: state('No answer from the server: the code step says try again', {
    step: 'code',
    typed: TYPED,
    pending: NUMBER,
    press: 'noAnswer',
  }),
  noAnswerStop: state('No answer from the server: Stop texts says try again, texts still on', {
    step: 'on',
    on: ON,
    press: 'noAnswer',
  }),
} satisfies Record<string, TextMeState>;

export type TextMeStateName = keyof typeof TEXT_ME_STATES;

export function textMeState(raw: string | null): TextMeState | null {
  return raw != null && Object.hasOwn(TEXT_ME_STATES, raw)
    ? TEXT_ME_STATES[raw as TextMeStateName]
    : null;
}

export const SAMPLE_E164 = { current: NUMBER, next: NEW_NUMBER };

function textAt(name: TextMeStateName): string {
  const who = 'kemi-adebayo';

  return `/demo/cue/${who}?text=${name}`;
}

export const TEXT_ME_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The Text me card under You’re on, phone first (390 px): narrow the window for the phone, widen it for tablet and desktop, where only the card’s place changes',
    states: [
      ...(Object.keys(TEXT_ME_STATES) as TextMeStateName[]).map((name) => ({
        to: textAt(name),
        name: TEXT_ME_STATES[name].name,
      })),
      {
        to: '/demo/events/evt-wed-4/schedule/cues/kemi-adebayo?text=preview',
        name: '10 Preview as Kemi Adebayo: Text me does nothing, and says so',
      },
      ...(['es', 'fr', 'pt'] as const).map((lang) => ({
        to: `${textAt('onWaitingBoth')}&lang=${lang}`,
        name: `6f Each text waiting for credits, read in ${lang}`,
      })),
      ...(['es', 'fr', 'pt'] as const).map((lang) => ({
        to: `${textAt('changeStopped')}&lang=${lang}`,
        name: `7e The stopped line and the heading, read in ${lang}`,
      })),
    ],
  },
];
