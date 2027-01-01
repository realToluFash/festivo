import type { Provider } from '@soirely/api-client';

import { type EventPlace, EVENT_PLACES } from '../../kit/eventNav.ts';
import {
  BAR,
  type CodeChoice,
  type CodeRole,
  DOOR,
  EVENT,
  nameProblem,
  numberProblem,
  plainCode,
  redeemed,
  type Redeemable,
} from './DoorCodeModel.ts';
import { tooShortFor, W } from './DoorCodeWords.ts';
import type { EventField } from '../../kit/fieldsAboveSend.ts';
import { ADULT } from '../staffAge/staffAgeWords.ts';

export const REDEEM_STATES = [
  'welcome',
  'camera',
  'enter',
  'signed-out',
  'enter-blank',
  'enter-short',
  'checking',
  'refused',
  'too-many',
  'name',
  'name-blank',
  'joining',
  'name-used-up',
  'event',
  'event-blank',
  'event-short',
  'event-adult-blank',
  'event-adult-confirmed',
  'sending',
  'join-as',
  'join-as-stopped',
  'join-as-refused',
  'member',
  'code',
  'code-texted',
  'code-wrong',
  'code-expired',
  'code-exhausted',
  'code-failed',
  'code-text-fails',
  'code-text-failed',
  'used-up',
  'event-keys',
  'event-keys-number',
  'event-keys-refused',
  'event-keys-failed',
  'event-keys-adult-blank',
  'code-second-number',
  'second-number',
  'code-two-factor',
  'code-two-factor-stopped',
  'two-factor',
  'two-factor-wrong',
  'two-factor-stopped',
  'two-factor-refused',
  'code-provider-only',
  'code-provider-only-apple',
  'code-provider-only-both',
  'provider-only',
  'provider-only-apple',
  'provider-only-both',
  'in',
  'in-shift-full',
  'in-shift-over',
  'event-in',
  'event-in-view',
  'people-in',
  'more-in',
] as const;
export type RedeemState = (typeof REDEEM_STATES)[number];

export type RedeemStep =
  | 'welcome'
  | 'camera'
  | 'enter'
  | 'tooMany'
  | 'named'
  | 'event'
  | 'joinAs'
  | 'member'
  | 'code'
  | 'twoFactor'
  | 'providerOnly'
  | 'in'
  | 'inside'
  | 'peopleIn';
export type PhoneStatus = 'entering' | 'wrong' | 'expired' | 'exhausted' | 'failed';

/** Where the person joining is, and what each step holds; a link opens any of them. */
export interface Flow {
  step: RedeemStep;
  code: Redeemable;
  typed: string;
  said: string | null;
  /** Held on its busy state for a link to show it, then lands. */
  held: boolean;
  name: string;
  number: string;
  nameSaid: string | null;
  numberSaid: string | null;
  /** The 18+ box over Send code: ticked for this attempt only, so every way back to the step finds it clear (sc-206778). */
  adult: boolean;
  adultSaid: string | null;
  /** The code filled up while they typed: the right phone code meets sc-72's one refusal (sc-4235). */
  full: boolean;
  usedUp: boolean;
  /** Send code did not get through: "Something went wrong on the way." above the fields, as the app says it. */
  failed: boolean;
  /** The field the keys come up on as the event step opens, for a link to show the keys up (sc-97734); null leaves it to the step. */
  keys: EventField | null;
  texted: boolean;
  /** "Text it to me instead" did not get through: its note under the buttons, until the next tap (sc-146027). */
  textFailed: boolean;
  /** The first "Text it to me instead" does not get through; the next one does. */
  textFails: boolean;
  digits: string;
  phone: PhoneStatus;
  who: string;
  role: CodeRole;
  tries: number;
  /** Inside the event with More open: Your account and Sign out (`more-in`). */
  more: boolean;
  /** The providers linked to the number's account, when its organisation signs in with Google or Apple only (sc-94849). */
  providers: readonly Provider[] | null;
  /** The organiser stops the code while the authenticator step is open, or once Join as shows (sc-209382). */
  stops: 'verifying' | 'joining' | null;
  authenticatorWrong: boolean;
  /** Join as was pressed on a stopped code: the one refusal above it. */
  joinRefused: boolean;
  /** Just signed out: "Signed out." above "Enter a door code", until the next step (sc-4235). */
  signedOut: boolean;
  /** The code's shift was not joined: You're in says why (sc-234). */
  notOn: 'full' | 'over' | null;
}

export const JOAO = { name: 'João Pereira', number: '912 345 412' } as const;
/** A verified alternative on another account: the right code signs it into nothing (sc-4235). */
export const RITA = { name: 'Rita Sousa', number: '916 480 233' } as const;

export const isSecondNumber = (number: string) =>
  number.replace(/\D/gu, '') === RITA.number.replace(/\D/gu, '');

/** An account with two-factor on: what she types is hers until the right codes, then the account's own name shows (sc-209382). */
export const KEMI = {
  typed: 'Kemi',
  account: 'Kemi Okafor',
  email: 'kemi.okafor@example.com',
  number: '914 220 365',
} as const;

const isKemi = (number: string) => number.replace(/\D/gu, '') === KEMI.number.replace(/\D/gu, '');

/** A member of Ìrè Events, Google linked: what she types is hers until the right code, then forgotten (sc-94849). */
export const BISI = { typed: 'Bisi', account: 'Bisi Adeyemi', number: '915 604 117' } as const;
export const PROVIDER_ORG = 'Ìrè Events';

/** As the API lists them, by provider name: Apple first. The line still reads "Google or Apple" (sc-96668). */
const LINKED = {
  google: ['google'],
  apple: ['apple'],
  both: ['apple', 'google'],
} as const satisfies Record<string, readonly Provider[]>;

function linkedIn(state: RedeemState): readonly Provider[] {
  if (state.endsWith('-apple')) return LINKED.apple;

  return state.endsWith('-both') ? LINKED.both : LINKED.google;
}

const isBisi = (number: string) => number.replace(/\D/gu, '') === BISI.number.replace(/\D/gu, '');

/** Only her number is refused: Google linked, or what her deep-linked state linked. Any other number signs in, whatever a state left behind. */
export function providersFor(flow: Flow): readonly Provider[] | null {
  return isBisi(flow.number) ? (flow.providers ?? LINKED.google) : null;
}

export function freshFlow(step: RedeemStep = 'welcome'): Flow {
  return {
    step,
    code: BAR,
    typed: '',
    said: null,
    held: false,
    name: '',
    number: '',
    nameSaid: null,
    numberSaid: null,
    adult: false,
    adultSaid: null,
    full: false,
    usedUp: false,
    failed: false,
    keys: null,
    texted: false,
    textFailed: false,
    textFails: false,
    digits: '',
    phone: 'entering',
    who: JOAO.name,
    role: BAR.role,
    tries: 0,
    more: false,
    providers: null,
    stops: null,
    authenticatorWrong: false,
    joinRefused: false,
    signedOut: false,
    notOn: null,
  };
}

/** What a press on Send code meets: each failing field's line, and the first of them in the order name, number, box, where the press lands. The code goes only with nothing in the way (sc-206778). */
export function sendCheck({
  name,
  number,
  hasCountry,
  adult,
}: {
  name: string;
  number: string;
  hasCountry: boolean;
  adult: boolean;
}): Pick<Flow, 'nameSaid' | 'numberSaid' | 'adultSaid'> & {
  stop: 'name' | 'country' | 'number' | 'adult' | null;
} {
  const nameSaid = nameProblem(name);
  const numberSaid = hasCountry ? numberProblem(number) : W.numberBlank;
  const adultSaid = adult ? null : ADULT.blank;
  const numberStop = hasCountry ? 'number' : 'country';

  return {
    nameSaid,
    numberSaid,
    adultSaid,
    stop:
      nameSaid != null
        ? 'name'
        : numberSaid != null
          ? numberStop
          : adultSaid != null
            ? 'adult'
            : null,
  };
}

/** Sign out lands on the code's first step, empty, as the browser's does (sc-4235). */
export function signedOut(): Flow {
  return { ...freshFlow('enter'), signedOut: true };
}

/** Sign out on Join as keeps the code: its name-and-number step, empty, under "Signed out." (sc-108230). */
export function signedOutOnCode(code: Flow['code']): Flow {
  return { ...freshFlow('event'), code, signedOut: true };
}

export function redeemStateOf(name: string | undefined): RedeemState {
  return REDEEM_STATES.find((state) => state === name) ?? 'welcome';
}

export function flowAt(state: RedeemState): Flow {
  const plain = freshFlow();
  const joao = { ...plain, name: JOAO.name, number: JOAO.number };
  const kemi = { ...plain, name: KEMI.typed, number: KEMI.number };

  switch (state) {
    case 'welcome':
      return plain;
    case 'camera':
      return { ...plain, step: 'camera' };
    case 'enter':
      return { ...plain, step: 'enter', typed: BAR.code };
    case 'signed-out':
      return signedOut();
    case 'enter-blank':
      return { ...plain, step: 'enter', said: W.codeBlank };
    case 'enter-short':
      return { ...plain, step: 'enter', typed: 'Q7KM 4X', said: W.codeShort };
    case 'checking':
      return { ...plain, step: 'enter', typed: BAR.code, held: true };
    case 'refused':
      return { ...plain, step: 'enter', typed: 'Q7KM 4XP3', said: W.refused, tries: 1 };
    case 'too-many':
      return { ...plain, step: 'tooMany' };
    case 'name':
      return { ...joao, step: 'named' };
    case 'name-blank':
      return { ...plain, step: 'named', nameSaid: W.nameBlank };
    case 'joining':
      return { ...joao, step: 'named', held: true };
    case 'name-used-up':
      return { ...plain, step: 'named', name: 'Hugo Faria', who: 'Hugo Faria', usedUp: true };
    case 'event':
      return { ...joao, step: 'event' };
    case 'event-blank':
      return {
        ...plain,
        step: 'event',
        nameSaid: W.nameBlank,
        numberSaid: W.numberBlank,
        adultSaid: ADULT.blank,
      };
    case 'event-short':
      return {
        ...joao,
        step: 'event',
        number: '912 345',
        numberSaid: tooShortFor(EVENT.countryName),
        adult: true,
      };
    case 'event-adult-blank':
      return { ...joao, step: 'event', adultSaid: ADULT.blank };
    case 'event-adult-confirmed':
      return { ...joao, step: 'event', adult: true };
    case 'sending':
      return { ...joao, step: 'event', adult: true, held: true };
    case 'join-as':
      return { ...plain, step: 'joinAs', who: KEMI.account };
    case 'join-as-stopped':
      return { ...plain, step: 'joinAs', who: KEMI.account, stops: 'joining' };
    case 'join-as-refused':
      return {
        ...plain,
        step: 'joinAs',
        who: KEMI.account,
        stops: 'joining',
        joinRefused: true,
      };
    case 'member':
      return { ...plain, step: 'member' };
    case 'code':
      return { ...joao, step: 'code' };
    case 'code-texted':
      return { ...joao, step: 'code', texted: true };
    case 'code-wrong':
      return { ...joao, step: 'code', digits: '713908', phone: 'wrong' };
    case 'code-expired':
      return { ...joao, step: 'code', texted: true, phone: 'expired' };
    case 'code-exhausted':
      return { ...joao, step: 'code', phone: 'exhausted' };
    case 'code-failed':
      return { ...joao, step: 'code', digits: '713908', phone: 'failed' };
    case 'code-text-fails':
      return { ...joao, step: 'code', textFails: true };
    case 'code-text-failed':
      return { ...joao, step: 'code', textFails: true, textFailed: true };
    case 'used-up':
      return {
        ...plain,
        step: 'event',
        name: 'Hugo Faria',
        number: '913 222 908',
        who: 'Hugo Faria',
        full: true,
        usedUp: true,
      };
    case 'event-keys':
      return { ...plain, step: 'event', keys: 'name' };
    case 'event-keys-number':
      return { ...plain, step: 'event', name: JOAO.name, keys: 'number' };
    case 'event-keys-refused':
      return { ...joao, step: 'event', usedUp: true, keys: 'name' };
    case 'event-keys-failed':
      return { ...joao, step: 'event', adult: true, failed: true, keys: 'name' };
    case 'event-keys-adult-blank':
      return { ...joao, step: 'event', adultSaid: ADULT.blank, keys: 'name' };
    case 'code-second-number':
      return { ...plain, ...RITA, step: 'code' };
    case 'second-number':
      return { ...plain, ...RITA, step: 'event', numberSaid: W.secondNumber };
    case 'code-two-factor':
      return { ...kemi, step: 'code' };
    case 'code-two-factor-stopped':
      return { ...kemi, step: 'code', stops: 'verifying' };
    case 'two-factor':
      return { ...kemi, step: 'twoFactor' };
    case 'two-factor-wrong':
      return { ...kemi, step: 'twoFactor', authenticatorWrong: true };
    case 'two-factor-stopped':
      return { ...kemi, step: 'twoFactor', stops: 'verifying' };
    case 'two-factor-refused':
      return {
        ...plain,
        step: 'enter',
        typed: BAR.code,
        said: W.refused,
        stops: 'verifying',
        who: KEMI.account,
      };
    case 'code-provider-only':
    case 'code-provider-only-apple':
    case 'code-provider-only-both':
      return {
        ...plain,
        step: 'code',
        name: BISI.typed,
        number: BISI.number,
        providers: linkedIn(state),
      };
    case 'provider-only':
    case 'provider-only-apple':
    case 'provider-only-both':
      return { ...plain, step: 'providerOnly', providers: linkedIn(state) };
    case 'in':
      return { ...joao, step: 'in' };
    case 'in-shift-full':
      return { ...joao, step: 'in', code: DOOR, role: DOOR.role, notOn: 'full' };
    case 'in-shift-over':
      return { ...joao, step: 'in', code: DOOR, role: DOOR.role, notOn: 'over' };
    case 'event-in':
      return { ...joao, step: 'inside' };
    case 'event-in-view':
      return { ...joao, step: 'inside', role: 'Can view' };
    case 'people-in':
      return { ...joao, step: 'peopleIn' };
    case 'more-in':
      return { ...joao, step: 'inside', more: true };
  }
}

/** The step a phone code ends on: the authenticator for an account with two-factor on, back to the number for a second number, Google or Apple only for a member whose organisation asks it (nothing typed kept), the one refusal for a code that filled meanwhile, else You're in. */
export function afterPhoneCode(flow: Flow): Flow {
  const providers = providersFor(flow);
  if (providers != null)
    return {
      ...flow,
      step: 'providerOnly',
      providers,
      name: '',
      number: '',
      digits: '',
      phone: 'entering',
      held: false,
    };
  if (isSecondNumber(flow.number))
    return {
      ...flow,
      step: 'event',
      numberSaid: W.secondNumber,
      digits: '',
      phone: 'entering',
      held: false,
    };
  if (isKemi(flow.number))
    return { ...flow, step: 'twoFactor', digits: '', phone: 'entering', held: false };

  return flow.full
    ? { ...flow, step: 'event', usedUp: true, digits: '', phone: 'entering', held: false }
    : { ...flow, step: 'in', who: flow.name.trim() === '' ? flow.who : flow.name.trim() };
}

/** The state the authenticator step ends on (sc-209382): Join as, or the one refusal on Enter a door code when the code was stopped meanwhile. */
export function stateAfterAuthenticator(flow: Pick<Flow, 'stops'>): RedeemState {
  if (flow.stops === 'verifying') return 'two-factor-refused';

  return flow.stops === 'joining' ? 'join-as-stopped' : 'join-as';
}

export interface RedeemParams {
  state?: string;
  code?: string;
  back?: string;
}

/** The route's params on a return from the recovery step; `back` is new each time, so a second return in one visit starts the flow again (sc-209382). */
export function recoveredTo(state: string, code: string | undefined, at: number): RedeemParams {
  return { state, ...(code != null && { code }), back: String(at) };
}

export function redeemKey({ state, code, back }: RedeemParams): string {
  const door = code == null ? null : redeemed(code);

  return [redeemStateOf(state), door?.code ?? '', back ?? ''].join('-');
}

export function flowOn(state: RedeemState, code: Redeemable): Flow {
  const flow = flowAt(state);

  return { ...flow, code, role: code.role, typed: flow.typed === '' ? '' : code.code };
}

/** What a typed code opens: nothing for the one the organiser stopped, tried again (sc-209382). */
export function openedBy(flow: Pick<Flow, 'stops' | 'code'>, typed: string): Redeemable | null {
  const stopped = flow.stops != null && plainCode(typed) === plainCode(flow.code.code);

  return stopped ? null : redeemed(typed);
}

/** Sent back to a refused code rather than refused on Continue: the keys stay down over the refusal (sc-209382). */
export function refusedOnArrival(flow: Pick<Flow, 'said' | 'tries'>): boolean {
  return flow.said === W.refused && flow.tries === 0;
}

export function phoneTitle(texted: boolean): string {
  return texted ? W.checkMessages : W.checkWhatsApp;
}

export function refusalOf(
  status: PhoneStatus,
  texted: boolean,
): { title: string; body: string } | null {
  switch (status) {
    case 'expired':
      return { title: W.expiredTitle, body: texted ? W.expiredBody : W.expiredBodyWhatsApp };
    case 'exhausted':
      return { title: W.exhaustedTitle, body: W.exhaustedBody };
    case 'failed':
      return { title: W.failedTitle, body: W.failedBody };
    default:
      return null;
  }
}

export type InsideArea = 'checkIn' | EventPlace;
const SEEN: readonly InsideArea[] = ['overview', 'guests', 'schedule', 'seating', 'people'];

/** Every level an account from outside can hold on an event: a join code's, an invite's or a job's (sc-4002, sc-4235). */
export type InsideLevel = CodeChoice | 'Can run the floor';
export const SERVICE_LEVELS = [
  'Can work the floor',
  'Can work the pass',
  'Can run the floor',
] as const satisfies readonly InsideLevel[];

export function isServiceLevel(level: InsideLevel): boolean {
  return SERVICE_LEVELS.some((one) => one === level);
}

/** The phone's tabs; every other area the role sees is in More. */
export const PHONE_AREAS: readonly InsideArea[] = ['overview', 'guests'];

/** What a level reaches inside the event (pm, 7 Nov, sc-72; sc-71): Can view and Can check guests in never Budget, Menu, Messages, Staff or Reports; Can edit every area but Budget, in the member sidebar's order; a service level Overview alone (sc-96279). */
export function areasFor(role: InsideLevel): InsideArea[] {
  if (role === 'Can edit') return EVENT_PLACES.filter((place) => place !== 'budget');
  if (isServiceLevel(role)) return ['overview'];

  return role === 'Can check guests in' ? ['checkIn', ...SEEN] : [...SEEN];
}

export function moreAreas(role: InsideLevel, phone: boolean): InsideArea[] {
  return phone ? areasFor(role).filter((area) => !PHONE_AREAS.includes(area)) : [];
}

export const AREA_WORDS: Record<InsideArea, string> = {
  checkIn: W.checkIn,
  overview: W.overview,
  guests: W.guests,
  schedule: W.schedule,
  seating: W.seating,
  people: W.people,
  menu: 'Menu',
  messages: 'Messages',
  staff: 'Staff',
  budget: 'Budget',
  reports: 'Reports',
};
