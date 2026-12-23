import { listFormat } from '@soirely/domain';

import { CTW, ctw } from './cannotTextWords.ts';
import type { Ticks, Untellable } from './messages.ts';
import type { Audience, OneGuest } from './messagesTo.ts';
import {
  type Pickable,
  seat,
  choseAudience,
  chosenIds,
  idOf,
  mobileCountryOf,
  pickedOf,
} from './messagesChoose.ts';
import { type Hour, type SmsReach, smsReachLine } from './messagesSms.ts';
import { MW } from './messagesWords.ts';
import { textsCredits } from './smsCredits.ts';

export { CTW, ctw };

export const CANNOT_TEXT_GROUP = 'Guests we can’t text (sc-201616)';

export const CANNOT_TEXT_STATES = [
  { key: 'cannotTextLine', name: 'SMS ticked: two guests in countries we can’t text' },
  { key: 'cannotTextCheck', name: 'The check: one text can go, and it waits for morning' },
  { key: 'cannotTextNobody', name: 'The check, SMS alone: nobody can be told' },
  { key: 'cannotTextStopped', name: 'Stopped texts, and their country closed: one reason' },
  { key: 'cannotTextReopened', name: 'Every country open again: Stopped texts still applies' },
  { key: 'cannotTextCloses', name: 'The last country closes after the check opened' },
  { key: 'cannotTextInvite', name: 'Send invitations: two guests we can’t text' },
  { key: 'cannotTextInviteCheck', name: 'Send invitations, the check' },
  { key: 'cannotTextInviteRefused', name: 'Send invitations refused: add an email address' },
  {
    key: 'cannotTextInviteMixed',
    name: 'Send invitations refused, one guest with no mobile: email or mobile',
  },
  {
    key: 'cannotTextInviteCloses',
    name: 'Send invitations: the last country closes after the check opened',
  },
  { key: 'cannotTextNotSent', name: 'Who it reached, SMS not sent' },
  { key: 'cannotTextFailed', name: 'Who it reached, SMS refused by Twilio (21408)' },
  {
    key: 'cannotTextNotSentReopened',
    name: 'Who it reached again, every country open: Try SMS instead is back',
  },
  {
    key: 'cannotTextNotSentCloses',
    name: 'Try SMS instead open, and Nigeria closes before Send by SMS',
  },
] as const;

export type CannotTextState = (typeof CANNOT_TEXT_STATES)[number]['key'];

export function isCannotTextState(state: string | null): state is CannotTextState {
  return CANNOT_TEXT_STATES.some((one) => one.key === state);
}

export type Closed = readonly string[];

export const TWO_CLOSED: Closed = ['US', 'NG'];
export const ALL_CLOSED: Closed = ['US', 'NG', 'GB'];
export const TWILIO_REFUSED = '21408';

const WITH_ARTICLE: Readonly<Record<string, string>> = {
  US: 'the United States',
  GB: 'the United Kingdom',
};
const REGIONS = new Intl.DisplayNames(['en'], { type: 'region' });

export function countryWords(country: string): string {
  return WITH_ARTICLE[country] ?? REGIONS.of(country) ?? country;
}

export function unavailable(country: string): string {
  return ctw.filled(CTW.unavailable, { country: countryWords(country) });
}

/** The demo's own word that a country closes before Send is answered. */
export function shutsNote(closed: Closed, closes: Closed): string {
  const shutting = closes.filter((country) => !closed.includes(country)).map(countryWords);

  return ctw.filled(CTW.shuts, {
    country: listFormat('en', { style: 'long', type: 'conjunction' }).format(shutting),
  });
}

export function refusedBy(country: string): string {
  return ctw.filled(CTW.refused, { country: countryWords(country), code: TWILIO_REFUSED });
}

export type Mobile = Pick<Pickable, 'mobile' | 'stoppedTexts'> & { country: string | undefined };

export type SmsWhy = 'noMobile' | 'stopped' | 'closed';

/** The one reason a text cannot go: an opt-out outranks a closed country, since it stays when the country reopens (pm #201903). */
export function smsWhyOf(guest: Mobile, closed: Closed): SmsWhy | null {
  if (!guest.mobile) return 'noMobile';
  if (guest.stoppedTexts === true) return 'stopped';

  return guest.country != null && closed.includes(guest.country) ? 'closed' : null;
}

export function smsWhyWords(guest: Mobile, closed: Closed): string | null {
  switch (smsWhyOf(guest, closed)) {
    case 'noMobile':
      return MW.noPhone;
    case 'stopped':
      return MW.stoppedTexts;
    case 'closed':
      return unavailable(guest.country ?? '');
    case null:
      return null;
  }
}

const mobileOf = (guest: Pickable): Mobile => ({ ...guest, country: mobileCountryOf(guest) });

export function smsWhyOfPicked(guest: Pickable, closed: Closed): string | null {
  return smsWhyWords(mobileOf(guest), closed);
}

export function reachOfMobiles(guests: readonly Mobile[], closed: Closed): SmsReach {
  const count = (why: SmsWhy | null) =>
    guests.filter((one) => smsWhyOf(one, closed) === why).length;

  return {
    reaches: count(null),
    noMobile: count('noMobile'),
    stopped: count('stopped'),
    closed: count('closed'),
  };
}

export function reachOfPicked(people: readonly Pickable[], closed: Closed): SmsReach {
  return reachOfMobiles(people.map(mobileOf), closed);
}

/** Who is named under the reach line, each with their one reason: everyone with a mobile a text cannot go to, and only while a closed country is one of the reasons. */
export function namedOf(
  guests: readonly (Mobile & { name: string })[],
  closed: Closed,
): readonly Untellable[] {
  if (!guests.some((one) => smsWhyOf(one, closed) === 'closed')) return [];

  return guests.flatMap((one) => {
    const why = smsWhyOf(one, closed);
    const words = smsWhyWords(one, closed);

    return why == null || why === 'noMobile' || words == null
      ? []
      : [{ name: one.name, why: [words] }];
  });
}

export function namedIn(audience: Audience, closed: Closed | undefined): readonly Untellable[] {
  return closed == null
    ? []
    : namedOf(
        pickedOf(chosenIds(audience)).map((one) => ({ ...mobileOf(one), name: one.name })),
        closed,
      );
}

function pickedFor(guest: { id: string; name: string }): Pickable | undefined {
  return pickedOf([guest.id])[0] ?? pickedOf([idOf(guest.name)])[0];
}

export function withRoutes(guest: OneGuest, closed: Closed | undefined): OneGuest {
  const picked = pickedFor(guest);

  if (closed == null || picked == null || !guest.mobile) return guest;

  const noText = smsWhyOfPicked(picked, closed);

  return noText == null ? guest : { ...guest, noText };
}

export interface SmsLine {
  line: string;
  names: readonly Untellable[];
}

export interface Routes {
  /** Null while no guest's country is closed: an invitation has no reach line then. */
  line: SmsLine | null;
  /** Every guest has a mobile in a closed country, so for those nothing reaches, an email address is the only remedy. */
  onlyEmailHelps: boolean;
}

export function routesOf(guests: readonly { id: string; name: string }[], closed: Closed): Routes {
  return routesOfMobiles(
    guests.flatMap((one) => {
      const picked = pickedFor(one);

      return picked == null ? [] : [{ ...mobileOf(picked), name: one.name }];
    }),
    closed,
  );
}

export function routesOfMobiles(
  people: readonly (Mobile & { name: string })[],
  closed: Closed,
): Routes {
  const names = namedOf(people, closed);

  return {
    line: names.length === 0 ? null : { line: smsReachLine(reachOfMobiles(people, closed)), names },
    onlyEmailHelps: people.length > 0 && people.every((one) => smsWhyOf(one, closed) === 'closed'),
  };
}

const ZONES: Readonly<Record<string, string>> = {
  US: 'America/New_York',
  GB: 'Europe/London',
  NG: 'Africa/Lagos',
};
const EARLY = new Date('2026-11-03T08:20:00Z');

function waitsFor(country: string): boolean {
  const zone = ZONES[country];
  if (zone == null) return false;
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: zone }).format(
      EARLY,
    ),
  );

  return hour < 9 || hour >= 20;
}

export function goingOf(
  audience: Audience,
  closed: Closed,
  hour: Hour | undefined,
): { credits: number; waiting: number } {
  const countries = pickedOf(chosenIds(audience))
    .map(mobileOf)
    .filter((one) => smsWhyOf(one, closed) == null)
    .flatMap((one) => (one.country == null ? [] : [one.country]));

  return {
    credits: textsCredits(countries.map((country) => ({ parts: 1, country }))),
    waiting: hour === 'early' ? countries.filter(waitsFor).length : 0,
  };
}

const guest = (
  id: string,
  name: string,
  country: string | null,
  more: Partial<Pickable> = {},
): Pickable => ({
  id,
  name,
  email: `${name.toLowerCase().replaceAll(' ', '.')}@gmail.com`,
  mobile: country != null,
  flag: null,
  country,
  ...more,
});

const NO_ADDRESS = { email: null, flag: 'noAddress' } as const;

const PEOPLE = {
  ryan: guest('ct-ryan', 'Ryan Cole', 'US'),
  tola: guest('ct-tola', 'Tola Bakare', 'NG', { bounces: true }),
  grace: guest('ct-grace', 'Grace Mensah', 'GB'),
  sade: guest('ct-sade', 'Sade Okafor', 'NG', NO_ADDRESS),
} as const;

const THREE = [PEOPLE.ryan, PEOPLE.tola, PEOPLE.grace];
const NO_EMAILS = THREE.map((one) => ({ ...one, id: `${one.id}-no-email`, ...NO_ADDRESS }));
const JOAQUIN = guest('ct-joaquin', 'Joaquín Ruiz', null, NO_ADDRESS);

function sampleOf(state: CannotTextState): readonly Pickable[] {
  switch (state) {
    case 'cannotTextInviteRefused':
    case 'cannotTextInviteCloses':
      return NO_EMAILS;
    case 'cannotTextInviteMixed':
      return [JOAQUIN, ...NO_EMAILS.slice(0, 2)];
    case 'cannotTextStopped':
    case 'cannotTextReopened':
      return [
        { ...PEOPLE.grace, id: 'ct-grace-stopped', stoppedTexts: true },
        PEOPLE.ryan,
        PEOPLE.tola,
      ];
    case 'cannotTextNotSent':
    case 'cannotTextFailed':
    case 'cannotTextNotSentReopened':
    case 'cannotTextNotSentCloses':
      return [...THREE, PEOPLE.sade];
    default:
      return THREE;
  }
}

export interface CannotTextSeed {
  to: Audience;
  step: 'write' | 'check';
  invite: boolean;
  ticks: Ticks;
  closed: Closed;
  /** The countries closed by the time Send reaches the server, when one closes while the check is open. */
  closes?: Closed;
  hour?: Hour;
  /** Already sent: Who it reached opens on it, with these countries refused by Twilio. */
  sent?: { refused: Closed; since?: Since };
  /** The guest whose Try SMS instead is open. */
  trying?: string;
}

/** What is closed as Who it reached is read, after the send, and by the time Send by SMS reaches the server. */
export interface Since {
  closed: Closed;
  closes?: Closed | undefined;
}

const BOTH: Ticks = { email: true, sms: true, whatsApp: false };
const SMS_ALONE: Ticks = { email: false, sms: true, whatsApp: false };
const BEFORE_NINE: Hour = 'early';

export function cannotTextSeedOf(state: CannotTextState): CannotTextSeed {
  const people = sampleOf(state);

  seat(people);

  const seed: CannotTextSeed = {
    to: choseAudience(people.map((one) => one.id)),
    step: 'check',
    invite: state.startsWith('cannotTextInvite'),
    ticks: BOTH,
    closed: TWO_CLOSED,
  };

  switch (state) {
    case 'cannotTextLine':
    case 'cannotTextInvite':
      return { ...seed, step: 'write' };
    case 'cannotTextCheck':
      return { ...seed, hour: BEFORE_NINE };
    case 'cannotTextNobody':
    case 'cannotTextStopped':
      return { ...seed, ticks: SMS_ALONE, closed: ALL_CLOSED };
    case 'cannotTextReopened':
      return { ...seed, ticks: SMS_ALONE, closed: [] };
    case 'cannotTextCloses':
      return { ...seed, ticks: SMS_ALONE, closes: ALL_CLOSED };
    case 'cannotTextInviteCheck':
      return seed;
    case 'cannotTextInviteRefused':
    case 'cannotTextInviteMixed':
      return { ...seed, closed: ALL_CLOSED };
    case 'cannotTextInviteCloses':
      return { ...seed, closes: ALL_CLOSED };
    case 'cannotTextNotSent':
      return { ...seed, sent: { refused: [] } };
    case 'cannotTextFailed':
      return { ...seed, closed: [], sent: { refused: TWO_CLOSED } };
    case 'cannotTextNotSentReopened':
      return { ...seed, sent: { refused: [], since: { closed: [] } } };
    case 'cannotTextNotSentCloses':
      return {
        ...seed,
        sent: { refused: [], since: { closed: [], closes: ['NG'] } },
        trying: PEOPLE.sade.id,
      };
  }
}
