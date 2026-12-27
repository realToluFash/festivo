import { domainOf, normaliseDomain, type OrganisationDetails } from '@soirely/domain';

import type { Picked } from '../../components/OrganisationPicker.tsx';
import type { CardSaid } from '../../kit/organisationSave.ts';
import { writtenTime, zoneName } from '../clock.ts';
import { SAMPLE } from '../samples.ts';
import type { LeadsCheckStart } from './leadsCheck.ts';
import { ASKING, type HandoverStart } from './MembersSample.ts';
import { DETAILS_WORDS, DOMAIN_WORDS } from './OrganisationWords.ts';
import { MEMBERS } from './sample.ts';
import type { ZoneLanguage } from '../zoneRow/zoneRows.ts';

/** The starting states a link can open: /demo/settings/organisation?state=delete. */
export const ORGANISATION_STATES = [
  'edit',
  'contactError',
  'currencyBlank',
  'currency',
  'language',
  'saved',
  'addDomain',
  'removeDomain',
  'cardsLoading',
  'replaceLink',
  'linkOff',
  'transfer',
  'transferred',
  'onlyOwner',
  'leave',
  'leaveMenu',
  'leavePicked',
  'leaveSending',
  'leaveFailed',
  'leaveNoWork',
  'leaveOne',
  'leaveChecking',
  'leaveLoadFailed',
  'delete',
  'deleteOnlyOwner',
  'deleteOnlyOwnerMistyped',
  'deleteOnlyOwnerUncounted',
  'domainBoth',
  'transferGoogle',
  'transferApple',
  'transferGoogleCode',
  'zone',
  'zoneCity',
  'zoneCountry',
  'zoneCountryPt',
  'zoneOffset',
  'zoneFormer',
  'zoneFormerPt',
  'zoneUtc',
  'zoneNone',
  'zoneOffsetNone',
  'zoneNoneLong',
  'countryNone',
  'currencyNone',
  'languageNone',
  'zoneHeld',
  'zoneFr',
  'zonePt',
  'countryNotAvailable',
  'countryChange',
  'countryKept',
] as const;

export type OrganisationState = (typeof ORGANISATION_STATES)[number];

export function organisationStateOf(name: string | undefined): OrganisationState | null {
  return ORGANISATION_STATES.find((state) => state === name) ?? null;
}

/** The time zone list's states (sc-125903): what its search holds, and the reader's language. */
export const ZONE_STATES: Partial<
  Record<OrganisationState, { typed: string; language: ZoneLanguage }>
> = {
  zone: { typed: '', language: 'en' },
  zoneCity: { typed: 'New York', language: 'en' },
  zoneCountry: { typed: 'Iran', language: 'en' },
  zoneCountryPt: { typed: 'Irão', language: 'pt' },
  zoneOffset: { typed: '+5', language: 'en' },
  zoneFormer: { typed: 'Calcutta', language: 'en' },
  zoneFormerPt: { typed: 'Calcutta', language: 'pt' },
  zoneUtc: { typed: 'UTC', language: 'en' },
  zoneNone: { typed: 'Atlantis', language: 'en' },
  zoneOffsetNone: { typed: '+13:15', language: 'en' },
  zoneNoneLong: { typed: 'zzqq'.repeat(10), language: 'en' },
  zoneHeld: { typed: '', language: 'en' },
  zoneFr: { typed: '+5', language: 'fr' },
  zonePt: { typed: 'Terr', language: 'pt' },
};

/** The other pickers open on a search that finds nothing (sc-200765). */
const NO_MATCH: Partial<Record<OrganisationState, Picked>> = {
  countryNone: 'countryCode',
  currencyNone: 'currency',
  languageNone: 'locale',
};

export const NO_MATCH_TYPED = 'zzqq';

/** A zone held in the spelling a venue gave it, which the list does not carry. */
export const HELD_SPELLING = 'Asia/Calcutta';

export interface OrganisationStart {
  role: string;
  /** The time zone list open over the details, with this in its search (sc-125903). */
  zone: { typed: string; language: ZoneLanguage } | null;
  /** The zone the organisation holds, when not the sample's. */
  timezone: string | null;
  said: CardSaid | null;
  screen: 'details' | 'addDomain' | 'transfer' | 'delete' | null;
  picking: Picked | null;
  /** What that picker's search already holds. */
  searched: string;
  contactWrong: boolean;
  /** Its currency never chosen (sc-909), Save refused with "Choose a currency.". */
  currencyBlank: boolean;
  ask: 'removeDomain' | 'replaceLink' | 'leave' | 'onlyOwner' | null;
  domainsLoading: boolean;
  link: 'on' | 'turnedOff' | 'failed';
  transferPicked: boolean;
  deleteMistyped: boolean;
  /** Delete with what a restore needs, for the only owner (sc-206806). */
  onlyOwnerDelete: boolean;
  deleteUncounted: boolean;
  /** Joining's domains also proved in Email domains (sc-560), which carry the Proved tag. */
  proved: readonly string[];
  /** Leave's handover (sc-614): where its Ask opens, and whether the one leaving leads anything in this state's sample. */
  leaving: HandoverStart | null;
  leadsAny: boolean;
  /** The one leaving leads a single event: Leave's words for 1. */
  leadsOne: boolean;
  /** Leave checking what you lead on its own row, or its failed Ask, before any Ask opens (sc-120407). */
  leaveCheck: LeadsCheckStart;
  /** An owner with no password, who confirms Transfer ownership with Google or Apple (sc-22601). */
  transferVia: 'google' | 'apple' | null;
  transferTwoFactor: boolean;
  /** Transfer ownership opens with Google or Apple already answered and the first candidate chosen, at the code step. */
  transferCodeStep: boolean;
  /** sc-150613, sc-158854: the organisation in the UK with Cuba picked under Country or nothing changed yet, or already in Cuba. */
  country: { saved: string; picked: string | null } | null;
}

/** Leave's states, as Ana Souza: the Ask with her two events, or today's when she leads none. */
export const LEAVE_STATES: readonly OrganisationState[] = [
  'leave',
  'leaveMenu',
  'leavePicked',
  'leaveSending',
  'leaveFailed',
  'leaveNoWork',
  'leaveOne',
  'leaveChecking',
  'leaveLoadFailed',
];

const JULIEN = 'julien@ire.events';

const CHECKS: Partial<Record<OrganisationState, LeadsCheckStart>> = {
  leaveChecking: 'checking',
  leaveLoadFailed: 'notLoaded',
};

function leavingStart(state: OrganisationState): HandoverStart {
  switch (state) {
    case 'leaveMenu':
      return { ...ASKING, menu: true };
    case 'leavePicked':
      return { ...ASKING, taker: JULIEN };
    case 'leaveSending':
      return { ...ASKING, phase: 'sending' };
    case 'leaveFailed':
      return { ...ASKING, phase: 'failed' };
    default:
      return ASKING;
  }
}

export const TRANSFERRED_TO = 'Priya Shah';

const AT_REST: Omit<OrganisationStart, 'role'> = {
  zone: null,
  timezone: null,
  said: null,
  screen: null,
  picking: null,
  searched: '',
  contactWrong: false,
  currencyBlank: false,
  ask: null,
  domainsLoading: false,
  link: 'on',
  transferPicked: false,
  deleteMistyped: false,
  onlyOwnerDelete: false,
  deleteUncounted: false,
  proved: [],
  leaving: null,
  leadsAny: true,
  leadsOne: false,
  leaveCheck: null,
  transferVia: null,
  transferTwoFactor: false,
  transferCodeStep: false,
  country: null,
};

/** What a state link opens on; an owner's states open on the page at rest for a member, who has no way to them. */
export function organisationStart(
  state: OrganisationState | null,
  role: string,
): OrganisationStart {
  const page = { ...AT_REST, role };
  if (state === 'onlyOwner' || (state != null && LEAVE_STATES.includes(state)))
    return role === 'Owner'
      ? { ...page, ask: 'onlyOwner' }
      : {
          ...page,
          ask: CHECKS[state] == null ? 'leave' : null,
          leaving: leavingStart(state),
          leadsAny: state !== 'leaveNoWork',
          leadsOne: state === 'leaveOne',
          leaveCheck: CHECKS[state] ?? null,
        };
  if (role !== 'Owner' || state == null) return page;
  const zone = ZONE_STATES[state];
  if (zone != null)
    return {
      ...page,
      screen: 'details',
      zone,
      timezone: state === 'zoneHeld' ? HELD_SPELLING : null,
    };
  const picking = NO_MATCH[state];
  if (picking != null) return { ...page, screen: 'details', picking, searched: NO_MATCH_TYPED };

  switch (state) {
    case 'edit':
    case 'contactError':
    case 'currencyBlank':
    case 'currency':
    case 'language':
      return {
        ...page,
        screen: 'details',
        contactWrong: state === 'contactError',
        currencyBlank: state === 'currencyBlank',
        picking: state === 'currency' ? 'currency' : state === 'language' ? 'locale' : null,
      };
    case 'saved':
      return { ...page, said: { kind: 'saved', words: DETAILS_WORDS.saved } };
    case 'addDomain':
      return { ...page, screen: 'addDomain' };
    case 'removeDomain':
    case 'replaceLink':
      return { ...page, ask: state };
    case 'cardsLoading':
      return { ...page, domainsLoading: true, link: 'failed' };
    case 'linkOff':
      return { ...page, link: 'turnedOff' };
    case 'leave':
    case 'leaveMenu':
    case 'leavePicked':
    case 'leaveSending':
    case 'leaveFailed':
    case 'leaveNoWork':
    case 'leaveOne':
    case 'leaveChecking':
    case 'leaveLoadFailed':
      return page;
    case 'transfer':
      return { ...page, screen: 'transfer', transferPicked: true };
    case 'transferGoogle':
    case 'transferApple':
    case 'transferGoogleCode':
      return {
        ...page,
        transferVia: state === 'transferApple' ? 'apple' : 'google',
        transferTwoFactor: state === 'transferGoogleCode',
        transferCodeStep: state === 'transferGoogleCode',
      };
    case 'transferred':
      return { ...page, role: 'Admin', said: { kind: 'transferred', to: TRANSFERRED_TO } };
    case 'deleteOnlyOwner':
    case 'deleteOnlyOwnerMistyped':
    case 'deleteOnlyOwnerUncounted':
      return {
        ...page,
        onlyOwnerDelete: true,
        deleteMistyped: state === 'deleteOnlyOwnerMistyped',
        deleteUncounted: state === 'deleteOnlyOwnerUncounted',
      };
    case 'delete':
      return { ...page, screen: 'delete', deleteMistyped: true };
    case 'domainBoth':
      return { ...page, proved: [YOUR_DOMAIN] };
    case 'countryNotAvailable':
    case 'countryChange':
      return {
        ...page,
        screen: 'details',
        country: { saved: 'GB', picked: state === 'countryNotAvailable' ? 'CU' : null },
      };
    case 'countryKept':
      return { ...page, screen: 'details', country: { saved: 'CU', picked: null } };
    default:
      return page;
  }
}

export const SEND_MS = 500;
export const LOADING_MS = 8000;
export const RETRY_MS = 1500;

/** Ire Events' details, as the board drew them; the contact is at the demo's own domain. */
export const SAMPLE_DETAILS: OrganisationDetails = {
  name: SAMPLE.organisation,
  countryCode: 'GB',
  contactAddress: 'hello@ire.events',
  currency: 'GBP',
  timezone: 'Europe/London',
  locale: 'en',
};

export const UK_DETAILS: OrganisationDetails = {
  ...SAMPLE_DETAILS,
  countryCode: 'GB',
  currency: 'GBP',
  timezone: 'Europe/London',
};

export const CUBA_DETAILS: OrganisationDetails = {
  ...SAMPLE_DETAILS,
  countryCode: 'CU',
  currency: 'USD',
  timezone: 'America/Havana',
};

export function startingDetails(country: { saved: string } | null): OrganisationDetails {
  if (country == null) return SAMPLE_DETAILS;

  return country.saved === 'CU' ? CUBA_DETAILS : UK_DETAILS;
}

export const MALFORMED_CONTACT = 'hello@ireevents';

export const DOMAINS_MOST = 5;
export const YOUR_DOMAIN = domainOf(SAMPLE.email) ?? 'ire.events';

/** Free mail domains, refused as the API refuses them: nobody owns gmail.com. */
const PUBLIC_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'mail.com',
  'yandex.com',
  'zoho.com',
]);

/** What the API refuses once it is sent: a full list, a domain listed already, a public one, one that is not yours. */
export function domainRefusal(typed: string, listed: readonly string[]): string | null {
  const domain = normaliseDomain(typed);

  if (listed.length >= DOMAINS_MOST) return DOMAIN_WORDS.full(DOMAINS_MOST);
  if (listed.includes(domain)) return DOMAIN_WORDS.listed(domain);
  if (PUBLIC_DOMAINS.has(domain)) return DOMAIN_WORDS.publicDomain;
  if (domain !== YOUR_DOMAIN) return DOMAIN_WORDS.notYours;

  return null;
}

export const CANDIDATES = MEMBERS.filter(
  (member) => member.status === 'active' && member.role != null && member.role !== 'Owner',
).map((member) => ({ name: member.name, initials: member.initials, role: member.role ?? '' }));

export const DELETE_COUNTS = { events: 4, guests: 512, members: 8 } as const;
export const RESTORE_DAYS = 30;

/** Thirty days on in London, the day in the locale's order, the time as the API writes it, `H:i`, and the zone as the server names it on that date: Friday, Dec 4 at 09:15 GMT. */
export function restoreDeadline(now: Date, locale: string): string {
  const zone = SAMPLE_DETAILS.timezone;
  const at = new Date(now.getTime() + RESTORE_DAYS * 24 * 60 * 60 * 1000);
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: zone,
  });
  return `${day.format(at)} at ${writtenTime(at, locale, zone)} ${zoneName(at, zone)}`;
}

const LINK_KEYS = ['7f3k9q', 'm2w8xd', 'q9h4tz', 'c6r1vb', 'x3n7pk'] as const;

export function requestLink(made: number): string {
  return `https://soirely.app/join/r/${LINK_KEYS[made % LINK_KEYS.length]}`;
}
