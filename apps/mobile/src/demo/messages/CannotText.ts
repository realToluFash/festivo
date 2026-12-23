import { listFormat } from '@soirely/domain';

import { CTW, smsDestinationWords } from './CannotTextWords.ts';
import { type ChannelKey, W, say } from './MessagesWords.ts';
import { type Pickable, seat } from './ToSample.ts';

export const CANNOT_TEXT_STATES = [
  'cannotTextLine',
  'cannotTextCheck',
  'cannotTextNobody',
  'cannotTextStopped',
  'cannotTextReopened',
  'cannotTextCloses',
  'cannotTextNotSent',
  'cannotTextFailed',
  'cannotTextNotSentReopened',
  'cannotTextNotSentCloses',
] as const;

export type CannotTextState = (typeof CANNOT_TEXT_STATES)[number];

export function isCannotTextState(state: string | null): state is CannotTextState {
  return CANNOT_TEXT_STATES.some((one) => one === state);
}

export const CANNOT_TEXT_GROUP =
  'Guests we can’t text (sc-201616) · phone, tablet portrait and landscape';

export const CANNOT_TEXT_BOARDS: Record<CannotTextState, readonly [string, string]> = {
  cannotTextLine: [
    'two guests in countries we can’t text',
    'SMS ticked: the reach line, and both named with their country under it',
  ],
  cannotTextCheck: [
    'the check, two guests we can’t text',
    'One text goes, and it waits until 09:00, their time; email tells everyone',
  ],
  cannotTextNobody: [
    'the check, SMS alone, nobody can be told',
    'Every country closed: two named, and See all 3',
  ],
  cannotTextStopped: [
    'the check, Stopped texts in a closed country',
    'Grace Mensah has the one reason, Stopped texts',
  ],
  cannotTextReopened: [
    'the check, every country open again',
    'Stopped texts still applies to Grace Mensah; the other two are texted',
  ],
  cannotTextCloses: [
    'the last country closes while the check is open',
    'Send to 3 people, then Who it reached: nobody was texted',
  ],
  cannotTextNotSent: [
    'who it reached, SMS not sent',
    'Reached by email stays Reached; no email address is Can’t be told; a bounce stays Bounced',
  ],
  cannotTextFailed: [
    'who it reached, SMS refused by Twilio (21408)',
    'The same four, the guest with no email address in Failed',
  ],
  cannotTextNotSentReopened: [
    'who it reached again, every country open',
    'Try SMS instead is back for Tola Bakare and Sade Okafor; each Not sent line stays',
  ],
  cannotTextNotSentCloses: [
    'try SMS instead, and Nigeria closes',
    'Sade Okafor: Send by SMS is refused with the country, nothing sent and no credits used',
  ],
};

export type Closed = readonly string[];

export interface Since {
  closed: Closed;
  closes?: Closed | undefined;
}

/** The countries Soirely cannot text for this message, and what they are by the time Send reaches it. */
export interface CannotText {
  closed: Closed;
  closes?: Closed | undefined;
  refused?: Closed;
  since?: Since;
  /** The clock Send was pressed at, so a text that waits for morning still does wherever the message is read. */
  sentAt?: string | undefined;
}

export const TWO_CLOSED: Closed = ['US', 'NG'];
export const ALL_CLOSED: Closed = ['US', 'NG', 'GB'];
const TWILIO_REFUSED = '21408';

/** 08:20 in London: the one country the sample can still text is before 09:00. */
export const EARLY = '2026-11-03T08:20:00Z';

const COUNTRY: Readonly<Record<string, string>> = {
  US: 'the United States',
  GB: 'the United Kingdom',
  NG: 'Nigeria',
};

const countryWords = (country: string): string => COUNTRY[country] ?? country;

export const unavailable = (country: string | undefined): string =>
  smsDestinationWords(country, null);

export const refusedBy = (country: string): string => smsDestinationWords(country, TWILIO_REFUSED);

export interface Texted {
  mobile: boolean;
  country?: string | undefined;
  stopped?: boolean | undefined;
}

export type SmsWhy = 'noMobile' | 'stopped' | 'closed';

/** The one reason a text cannot go: an opt-out outranks a closed country, since it stays when the country reopens (pm #201903). */
export function smsWhyOf(guest: Texted, closed: Closed): SmsWhy | null {
  if (!guest.mobile) return 'noMobile';
  if (guest.stopped === true) return 'stopped';

  return guest.country != null && closed.includes(guest.country) ? 'closed' : null;
}

export function smsWhyWords(guest: Texted, closed: Closed): string | null {
  switch (smsWhyOf(guest, closed)) {
    case 'noMobile':
      return W.noPhone;
    case 'stopped':
      return W.stoppedTexts;
    case 'closed':
      return unavailable(guest.country);
    case null:
      return null;
  }
}

export function cannotTextLine(guests: readonly Texted[], closed: Closed): string {
  const count = (why: SmsWhy | null) =>
    guests.filter((one) => smsWhyOf(one, closed) === why).length;
  const cant = [
    ...(count('noMobile') > 0 ? [say.noMobile(count('noMobile'))] : []),
    ...(count('stopped') > 0 ? [say.stoppedTexts(count('stopped'))] : []),
    ...(count('closed') > 0 ? [CTW.closed(count('closed'))] : []),
  ];

  return [
    say.smsReaches(count(null), guests.length),
    ...(cant.length > 0
      ? [listFormat('en-US', { style: 'long', type: 'conjunction' }).format(cant)]
      : []),
  ].join(' · ');
}

type Named = Texted & { name: string };

/** Who is named under the reach line: everyone with a mobile a text cannot go to, and only while a closed country is one of the reasons. */
export function namedOf(guests: readonly Named[], closed: Closed): readonly string[] {
  if (!guests.some((one) => smsWhyOf(one, closed) === 'closed')) return [];

  return guests.flatMap((one) => {
    const words = smsWhyWords(one, closed);

    return !one.mobile || words == null ? [] : [`${one.name} · ${words}`];
  });
}

export function untoldOf(
  guests: readonly (Named & { email: boolean })[],
  channels: Readonly<Record<ChannelKey, boolean>>,
  closed: Closed,
  byWhatsApp: (name: string) => boolean,
): readonly { guest: Named; words: string }[] {
  return guests.flatMap((guest) => {
    const smsWhy = smsWhyWords(guest, closed);
    const told =
      (channels.email && guest.email) ||
      (channels.sms && smsWhy == null) ||
      (channels.wa && byWhatsApp(guest.name));
    const why = [
      ...(channels.email && !guest.email ? [W.noEmail] : []),
      ...(channels.sms && smsWhy != null ? [smsWhy] : []),
    ];

    return told ? [] : [{ guest, words: [guest.name, ...why].join(' · ') }];
  });
}

const NAMED = 2;

export interface Routes {
  line: string;
  names: readonly string[];
  more: string | null;
  onlyEmailHelps: boolean;
}

export function routesSaid({ line, names, more }: Routes): string {
  return [line, ...names, ...(more == null ? [] : [more])].join('. ');
}

/** An invitation's reach; null while no guest's country is closed. Once nobody can be reached for mixed reasons, everyone is named with all of theirs. */
export function routesOf(
  guests: readonly (Named & { email: boolean })[],
  closed: Closed,
): Routes | null {
  const cannot = namedOf(guests, closed);
  if (cannot.length === 0) return null;
  const onlyEmailHelps = guests.every((one) => smsWhyOf(one, closed) === 'closed');
  const nobody = guests.every((one) => !one.email && smsWhyOf(one, closed) != null);
  const names =
    nobody && !onlyEmailHelps
      ? guests.map((one) =>
          [one.name, W.noEmail, smsWhyWords(one, closed)].filter(Boolean).join(' · '),
        )
      : cannot;

  return {
    line: cannotTextLine(guests, closed),
    names: names.slice(0, NAMED),
    more: names.length > NAMED ? CTW.andMore(names.length - NAMED) : null,
    onlyEmailHelps,
  };
}

const guest = (
  id: string,
  name: string,
  country: string,
  more: Partial<Pickable> = {},
): Pickable => ({
  id,
  name,
  email: `${name.toLowerCase().replaceAll(' ', '.')}@gmail.com`,
  mobile: true,
  flag: null,
  country,
  ...more,
});

const RYAN = guest('ct-ryan', 'Ryan Cole', 'US', { seen: true });
const TOLA = guest('ct-tola', 'Tola Bakare', 'NG', { bounces: true });
const GRACE = guest('ct-grace', 'Grace Mensah', 'GB');
const GRACE_STOPPED = { ...GRACE, id: 'ct-grace-stopped', stopped: true };
const SADE = guest('ct-sade', 'Sade Okafor', 'NG', { email: null, flag: 'noAddress' });

function sampleOf(state: CannotTextState): readonly Pickable[] {
  switch (state) {
    case 'cannotTextStopped':
    case 'cannotTextReopened':
      return [RYAN, TOLA, GRACE_STOPPED];
    case 'cannotTextNotSent':
    case 'cannotTextFailed':
    case 'cannotTextNotSentReopened':
    case 'cannotTextNotSentCloses':
      return [RYAN, TOLA, GRACE, SADE];
    default:
      return [RYAN, TOLA, GRACE];
  }
}

export interface CannotTextSeed {
  chosen: readonly string[];
  step: 'write' | 'check' | 'sent';
  channels: Record<ChannelKey, boolean>;
  countries: CannotText;
  clock?: string;
  trying?: `guest:${string}`;
}

const BOTH = { email: true, sms: true, wa: false };
const SMS_ALONE = { email: false, sms: true, wa: false };

export function cannotTextSeedOf(state: CannotTextState): CannotTextSeed {
  const people = sampleOf(state);

  seat(people);

  const seed: CannotTextSeed = {
    chosen: people.map((one) => one.id),
    step: 'check',
    channels: BOTH,
    countries: { closed: TWO_CLOSED },
  };

  switch (state) {
    case 'cannotTextLine':
      return { ...seed, step: 'write' };
    case 'cannotTextCheck':
      return { ...seed, clock: EARLY };
    case 'cannotTextNobody':
    case 'cannotTextStopped':
      return { ...seed, channels: SMS_ALONE, countries: { closed: ALL_CLOSED } };
    case 'cannotTextReopened':
      return { ...seed, channels: SMS_ALONE, countries: { closed: [] } };
    case 'cannotTextCloses':
      return {
        ...seed,
        channels: SMS_ALONE,
        countries: { closed: TWO_CLOSED, closes: ALL_CLOSED },
      };
    case 'cannotTextNotSent':
      return { ...seed, step: 'sent' };
    case 'cannotTextFailed':
      return { ...seed, step: 'sent', countries: { closed: [], refused: TWO_CLOSED } };
    case 'cannotTextNotSentReopened':
      return { ...seed, step: 'sent', countries: { closed: TWO_CLOSED, since: { closed: [] } } };
    case 'cannotTextNotSentCloses':
      return {
        ...seed,
        step: 'sent',
        countries: { closed: TWO_CLOSED, since: { closed: [], closes: ['NG'] } },
        trying: `guest:${SADE.id}`,
      };
  }
}

export function closedNow({ closes, ...countries }: CannotText): CannotText {
  return closes == null ? countries : { ...countries, closed: closes };
}

/** What a follow-up starts from: the countries as they are now. */
export function routesAfter(countries: CannotText): CannotText {
  return countries.since ?? { closed: countries.closed };
}

function shutsNote(closed: Closed, closes: Closed): string {
  const shutting = closes.filter((country) => !closed.includes(country)).map(countryWords);

  return CTW.shuts(listFormat('en-US', { style: 'long', type: 'conjunction' }).format(shutting));
}

export function cannotTextNote(
  countries: CannotText | undefined,
  clock: string | undefined,
): string | null {
  if (countries?.closes != null) return shutsNote(countries.closed, countries.closes);

  return countries != null && clock === EARLY ? CTW.early : null;
}
