import type { TFunction } from 'i18next';
import {
  type OrganisationDetails,
  type OrganisationField,
  ORGANISATION_FIELDS,
  companyDomainProblem,
  countryChoices,
  currencyChoices,
  domainOf,
  languageChoices,
  normaliseDomain,
  organisationChanges,
  organisationProblem,
  shortTimeZoneName,
  typedNameMatches,
  withCurrent,
} from '@soirely/domain';

import { writtenTime } from './clock.ts';
import { type AskWords, HANDOVER_WORDS as H, type HandStart, handStart } from './handover.ts';
import { DOMAIN, ORGANISATION as ORG, sampleLeads, samplePeople } from './members.ts';
import { SAMPLE } from './rules.ts';
import { HELD_STEPS, type HeldStep } from './security.ts';
import { type DemoLink, VIEWERS, type Viewer, settingsPath } from './settings.ts';
import { type Role, roleOf } from './signInRules.ts';
import { heldZoneName, ZONE_LISTS, type ZoneLanguage } from './zoneRows.ts';

export const DETAILS_WORDS = {
  details: 'Details',
  edit: 'Edit details',
  editTitle: 'Organisation details',
  name: 'Name',
  countryCode: 'Country',
  contactAddress: 'Contact address',
  currency: 'Currency',
  timezone: 'Time zone',
  locale: 'Language for invitations',
  defaults: 'Defaults for new events',
  invitations: 'Invitations',
  defaultsNote:
    'Currency and time zone: new events start with these. Events you already have keep theirs.',
  languageHint:
    'Invitation emails to people without a Soirely account are written in this language. People who already have an account get theirs in their own language.',
  save: 'Save',
  saving: 'Saving…',
  savedSays: 'Saved',
  saved: `Saved. Everyone in ${ORG} sees the new details on their next screen.`,
  savedLanguage: (language: string) =>
    `Saved. Invitation emails to people without a Soirely account go out in ${language} from now on. Invitations already sent are not sent again.`,
  discardLine: `${ORG} stays as it was.`,
  nameBlank: "Enter the organisation's name.",
  currencyBlank: 'Choose a currency.',
  contactBlank: 'Enter a contact email address.',
  contactInvalid: 'That does not look like an email address. Check it has an @ and a domain.',
  currencyRetired: (code: string) => `${code} (no longer in use)`,
  readOnly: (role: Role) =>
    `Your role, ${role}, can see these but not change them. Owners and admins can.`,
} as const;

export const DOMAIN_WORDS = {
  title: 'Company domain joining',
  lead: `People whose main email address is at a domain on this list can ask to join ${ORG} when they sign up. Somebody who can manage members answers each one.`,
  off: 'Off',
  offUntil: 'It is off until you add a domain.',
  working: 'People at it can ask to join',
  stopped: 'Stopped',
  stoppedBody: (domain: string) =>
    `Another organisation has proved ${domain} on Enterprise, so its listing is the only one that works. Remove ${domain} from this list.`,
  remove: 'Remove…',
  removeLabel: (domain: string) => `Remove ${domain}`,
  removeTitle: (domain: string) => `Remove ${domain}?`,
  removeBody: (domain: string) => `People at ${domain} can no longer ask to join this way.`,
  keep: 'Keep it',
  add: 'Add domain',
  addTitle: 'Add a domain',
  addVerb: 'Add',
  field: 'Domain',
  help: (email: string, most: number) =>
    `Only a domain your own address is at. Yours is ${email}. Up to ${most} domains.`,
  full: (most: number) =>
    `That is ${most} domains, the most the list can hold. Remove one to add another.`,
  blank: (example: string) => `Enter a domain, like ${example}.`,
  shape: (example: string) => `Enter a domain with a dot and no spaces, like ${example}.`,
  listed: (domain: string) => `${domain} is already on the list.`,
  publicDomain: 'You cannot use a public email domain.',
  notYours: 'Add a domain your own address is at.',
  added: 'Added. People whose main email address is at it can now ask to join.',
  removed: (domain: string) => `${domain} removed.`,
  proved: 'Proved',
} as const;

export const LINK_WORDS = {
  title: 'Requests to join',
  lead: `Anybody with this link can ask to join ${ORG}. Somebody who can manage members answers each request.`,
  linkLabel: 'Request link',
  copy: 'Copy link',
  help: 'Share it with the people you want to hear from. There is no list of organisations to find you in.',
  replace: 'Replace link…',
  replaceTitle: 'Replace the link?',
  replaceBody: 'This link stops working as soon as you replace it.',
  replaceConfirm: 'Replace link',
  keep: 'Keep it',
  on: 'The request link is on.',
  off: 'The request link is off. It will not work again: turning it on makes a new one.',
  replaced: 'The link is replaced. The old one no longer works.',
  copied: 'Link copied.',
  unreadable: 'The request link could not be loaded.',
} as const;

export const OWNERSHIP_WORDS = {
  title: 'Ownership and leaving',
  transfer: 'Transfer ownership',
  transferVerb: 'Transfer',
  transferNote: `Hand ${ORG} to another member. Asks for your password first.`,
  transferBody: `The new owner can change billing, members and these settings, and can delete ${ORG}. You become an admin.`,
  newOwner: 'New owner',
  ownerBlank: 'Choose who becomes the owner.',
  password: 'Your password',
  passwordBlank: 'Enter your password.',
  passwordWrong: 'That is not your password. Nothing was changed. Try again, or reset it by email.',
  passwordWhy: `So that nobody who picks up this device can give ${ORG} away.`,
  code: 'Code',
  codeHelp: 'From your authenticator app, or one of your recovery codes.',
  codeBlank: 'Enter a code from your app, or a recovery code.',
  codeWrong: 'That code did not work. Check your app and try again.',
  bothEmailed: (name: string) => `You and ${name} each get an email saying it happened.`,
  theNewOwner: 'the new owner',
  transferred: (name: string) => `${name} is now the owner`,
  transferredLine: 'You are an Admin. You both have an email saying so.',
  leave: `Leave ${ORG}`,
  leaveOpener: `Leave ${ORG}…`,
  leaveNote: `You lose access to its events. Everything you made stays with ${ORG}.`,
  leaveTitle: `Leave ${ORG}?`,
  leaveBody: `You lose access to ${ORG} as soon as you leave.`,
  stay: 'Stay',
  onlyOwnerTitle: 'You are the only owner',
  onlyOwnerBody: 'Make somebody else an owner, then you can leave.',
  deleteOpener: 'Delete organisation…',
  deleteNote: 'Deletes every event, guest and member record in it.',
  deleteTitle: `Delete ${ORG}?`,
  deleteVerb: 'Delete',
  deleteWarningTitle: 'Everything in it goes',
  deleteWindow: (deadline: string) =>
    `This deletes it for everybody now. Soirely support can restore it until ${deadline}; after that it is gone for good.`,
  restoreNeeds:
    'Support can restore an organisation within 30 days of its deletion only if it still has an active owner.',
  restoreOnly:
    'You are the only owner. Once your account deletion starts, support cannot restore this organisation.',
  deleteCounting: 'Counting what it holds…',
  deleteUncounted:
    'We could not count what it holds. Deleting it still deletes every event, guest and member in it, for everybody, now. Soirely support can restore it for 30 days.',
  deleteType: `Type ${ORG} to confirm`,
  deleteMismatch: `Type ${ORG} exactly as shown to delete it.`,
  deleteMatches: 'That matches.',
  deleteExactly: 'Exactly as it is written, accents included.',
} as const;

/** Leave's confirm with the events the leaver leads in it (sc-614): today's words around the handover's. */
export function leaveAsk(count: number): AskWords {
  return {
    title: OWNERSHIP_WORDS.leaveTitle,
    lead: H.youLead(count),
    last: OWNERSHIP_WORDS.leaveBody,
    keep: OWNERSHIP_WORDS.stay,
    go: OWNERSHIP_WORDS.leave,
    red: true,
    busy: H.busy.leave,
    failed: H.failed.leave,
    checking: H.checking(null),
    notLoaded: H.notLoaded(null),
  };
}

export const TRY_AGAIN = 'Try again';
export const LOADING = 'Loading…';

export type Hold = 'twoFactor' | 'linking';

/** What keeps an admin's changes back, as the product's readOnlyUntil lines say it, and the one step that ends it. */
export const HOLDS: Record<Hold, { line: string; step: HeldStep }> = {
  twoFactor: {
    line: `${ORG} asks its owners and admins to use two-factor. Until you turn it on, you can see these but not change them.`,
    step: HELD_STEPS.turnOn,
  },
  linking: {
    line: `${ORG} signs in with Google or Apple only. Until you link one, you can see these but not change them.`,
    step: HELD_STEPS.link,
  },
};

/** The time zone list's states (sc-125903): what is typed in its search, and in which language. */
export const ZONE_STATES = {
  zone: { typed: '', language: 'en', name: 'The list, London chosen' },
  zoneCity: { typed: 'New York', language: 'en', name: 'Found by city: “New York”' },
  zoneCountry: { typed: 'Iran', language: 'en', name: 'Found by country: “Iran”' },
  zoneCountryPt: { typed: 'Irão', language: 'pt', name: 'Found by country in Portuguese: “Irão”' },
  zoneOffset: {
    typed: '+5',
    language: 'en',
    name: 'Found by offset: “+5”, +05:00, +05:30 and +05:45',
  },
  zoneFormer: { typed: 'Calcutta', language: 'en', name: 'Found by a former name: “Calcutta”' },
  zoneFormerPt: {
    typed: 'Calcutta',
    language: 'pt',
    name: 'A former name in Portuguese: Índia · ex-Calcutta',
  },
  zoneUtc: { typed: 'UTC', language: 'en', name: 'UTC: the city and offset, no country' },
  zoneNone: { typed: 'Atlantis', language: 'en', name: 'No match: “Atlantis”' },
  zoneOffsetNone: { typed: '+13:15', language: 'en', name: 'No match: “+13:15”' },
  zoneHeld: {
    typed: '',
    language: 'en',
    name: 'A held zone the list lacks: Calcutta, its city alone',
  },
  zoneFr: { typed: '+5', language: 'fr', name: 'French, the longest rows: “+5”' },
} as const satisfies Record<string, { typed: string; language: ZoneLanguage; name: string }>;

type ZoneState = keyof typeof ZONE_STATES;

const ZONE_STATES_LIST = Object.keys(ZONE_STATES) as ZoneState[];

function isZoneState(name: string | null): name is ZoneState {
  return name != null && Object.hasOwn(ZONE_STATES, name);
}

/** A zone held in the spelling a venue gave it, which the list does not carry. */
export const HELD_SPELLING = 'Asia/Calcutta';

export const GENERAL_STATES = [
  'edit',
  'contactError',
  'currency',
  'language',
  'saved',
  'addDomain',
  'removeDomain',
  'cardsLoading',
  'replaceLink',
  'linkOff',
  'transfer',
  'previewTransfer',
  'previewTransferWrong',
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
  'heldTwoFactor',
  'heldLinked',
  'domainStopped',
  'deleteUncounted',
  'deleteOnlyOwner',
  'deleteOnlyOwnerMistyped',
  'deleteOnlyOwnerUncounted',
  'domainBoth',
  'countryNotAvailable',
  'countryNotAvailableSaved',
  'countryKept',
  ...ZONE_STATES_LIST,
] as const;

export type GeneralState = (typeof GENERAL_STATES)[number];

const LEAVES = [
  'leave',
  'leaveMenu',
  'leavePicked',
  'leaveSending',
  'leaveFailed',
  'leaveNoWork',
  'leaveOne',
  'leaveChecking',
  'leaveLoadFailed',
] as const;

type Leave = (typeof LEAVES)[number];

function isLeave(name: GeneralState | null): name is Leave {
  return LEAVES.some((leave) => leave === name);
}

/** Leave's handover (sc-614): it starts on Nobody, and Julien is the one picked. */
function leaveStart(name: Leave): HandStart {
  switch (name) {
    case 'leaveMenu':
      return handStart(null, { menu: true });
    case 'leavePicked':
      return handStart(VIEWERS.julien.id);
    case 'leaveSending':
      return handStart(null, { phase: 'held' });
    case 'leaveFailed':
      return handStart(null, { phase: 'failed' });
    case 'leaveLoadFailed':
      return handStart(null, { phase: 'notLoaded' });
    default:
      return handStart(null);
  }
}

export function generalStateOf(name: string): GeneralState | null {
  return GENERAL_STATES.find((state) => state === name) ?? null;
}

export type Picked = Exclude<OrganisationField, 'name' | 'contactAddress'>;
export type Typed = 'name' | 'contactAddress';
export type CardSaid = { kind: 'saved'; words: string } | { kind: 'transferred'; to: string };

export interface Domain {
  name: string;
  stopped: boolean;
  /** Also proved in Data and control › Email domains (sc-560): the row carries the Proved tag. */
  proved?: boolean;
}

export interface GeneralStart {
  role: Role;
  hold: Hold | null;
  said: CardSaid | null;
  dialog: 'details' | 'addDomain' | 'transfer' | 'delete' | null;
  picking: Picked | null;
  contactWrong: boolean;
  ask: 'removeDomain' | 'replaceLink' | 'leave' | 'onlyOwner' | null;
  domains: Domain[];
  domainsLoading: boolean;
  link: 'on' | 'turnedOff' | 'failed';
  transferPicked: boolean;
  /** The site is in preview, so nothing leads to a password reset (sc-202137). */
  preview: boolean;
  transferWrong: boolean;
  deleteMistyped: boolean;
  /** The only owner reads that deleting their own account ends the restore (sc-206806). */
  deleteOnlyOwner: boolean;
  counted: boolean;
  hand: HandStart;
  leads: readonly string[];
  /** Leave's row checking what the member leads, held for the link to show it, before its Ask opens (sc-120407). */
  leaveChecking: boolean;
  /** The time zone list open with this typed in its search (sc-125903). */
  zone: { typed: string; language: ZoneLanguage } | null;
  /** The zone the organisation holds, when not the sample's. */
  timezone: string | null;
  /** The country picked in the open details, and whether Save was pressed on it (sc-150613). */
  country: { chosen: string; pressed: boolean } | null;
  /** The country the organisation holds, when not the sample's. */
  savedCountry: string | null;
}

export const TRANSFERRED_TO = 'Priya Shah';
export const YOUR_DOMAIN = domainOf(SAMPLE.email) ?? DOMAIN;

const AT_REST: Omit<GeneralStart, 'role' | 'hand' | 'leads'> = {
  country: null,
  savedCountry: null,
  leaveChecking: false,
  zone: null,
  timezone: null,
  hold: null,
  said: null,
  dialog: null,
  picking: null,
  contactWrong: false,
  ask: null,
  domains: [{ name: YOUR_DOMAIN, stopped: false }],
  domainsLoading: false,
  link: 'on',
  transferPicked: false,
  preview: false,
  transferWrong: false,
  deleteMistyped: false,
  deleteOnlyOwner: false,
  counted: true,
};

/** What a state link opens on: one the viewer has no way to opens the page at rest, as the app's Organisation does. */
export function generalStart(
  state: string,
  viewer: Pick<Viewer, 'id' | 'owns' | 'manages'>,
): GeneralStart {
  const role = roleOf(viewer);
  const name = generalStateOf(state);
  const led = sampleLeads()[viewer.id] ?? [];
  const leads = name === 'leaveNoWork' ? [] : name === 'leaveOne' ? led.slice(0, 1) : led;
  const page: GeneralStart = { ...AT_REST, role, hand: handStart(null), leads };
  const owner = role === 'Owner';

  if (name === 'onlyOwner') return owner ? { ...page, ask: 'onlyOwner' } : page;
  if (isLeave(name))
    return owner
      ? { ...page, ask: 'onlyOwner' }
      : name === 'leaveChecking'
        ? { ...page, leaveChecking: true }
        : { ...page, ask: 'leave', hand: leaveStart(name) };
  if (name === 'heldTwoFactor' || name === 'heldLinked')
    return role === 'Admin'
      ? { ...page, hold: name === 'heldTwoFactor' ? 'twoFactor' : 'linking' }
      : page;
  if (name == null || role === 'Member') return page;
  if (isZoneState(name)) {
    const { typed, language } = ZONE_STATES[name];

    return {
      ...page,
      dialog: 'details',
      picking: 'timezone',
      zone: { typed, language },
      timezone: name === 'zoneHeld' ? HELD_SPELLING : null,
    };
  }

  switch (name) {
    case 'edit':
    case 'contactError':
    case 'currency':
    case 'language':
      return {
        ...page,
        dialog: 'details',
        contactWrong: name === 'contactError',
        picking: name === 'currency' ? 'currency' : name === 'language' ? 'locale' : null,
      };
    case 'countryNotAvailable':
    case 'countryNotAvailableSaved':
      return {
        ...page,
        dialog: 'details',
        country: { chosen: 'CU', pressed: name === 'countryNotAvailableSaved' },
      };
    case 'countryKept':
      return { ...page, dialog: 'details', savedCountry: 'CU' };
    case 'saved':
      return { ...page, said: { kind: 'saved', words: DETAILS_WORDS.saved } };
    case 'addDomain':
      return { ...page, dialog: 'addDomain' };
    case 'removeDomain':
    case 'replaceLink':
      return { ...page, ask: name };
    case 'cardsLoading':
      return { ...page, domainsLoading: true, link: 'failed' };
    case 'linkOff':
      return { ...page, link: 'turnedOff' };
    case 'domainStopped':
      return { ...page, domains: [{ name: YOUR_DOMAIN, stopped: true }] };
    case 'domainBoth':
      return { ...page, domains: [{ name: YOUR_DOMAIN, stopped: false, proved: true }] };
    case 'transfer':
      return owner ? { ...page, dialog: 'transfer', transferPicked: true } : page;
    case 'previewTransfer':
      return owner ? { ...page, dialog: 'transfer', preview: true } : page;
    case 'previewTransferWrong':
      return owner ? { ...page, dialog: 'transfer', preview: true, transferWrong: true } : page;
    case 'transferred':
      return owner
        ? { ...page, role: 'Admin', said: { kind: 'transferred', to: TRANSFERRED_TO } }
        : page;
    case 'delete':
    case 'deleteUncounted':
    case 'deleteOnlyOwner':
    case 'deleteOnlyOwnerMistyped':
    case 'deleteOnlyOwnerUncounted':
      return owner
        ? {
            ...page,
            dialog: 'delete',
            deleteMistyped: name === 'delete' || name === 'deleteOnlyOwnerMistyped',
            deleteOnlyOwner: name.startsWith('deleteOnlyOwner'),
            counted: name !== 'deleteUncounted' && name !== 'deleteOnlyOwnerUncounted',
          }
        : page;
  }
}

export interface CardWords {
  says: string;
  line: string;
  said: boolean;
  lock: string | null;
  step: string | null;
}

export function cardWords(
  details: OrganisationDetails,
  said: CardSaid | null,
  role: Role,
  hold: Hold | null,
): CardWords {
  const lock =
    hold != null ? HOLDS[hold].line : role === 'Member' ? DETAILS_WORDS.readOnly(role) : null;
  const step =
    hold != null ? HOLDS[hold].step.label : role === 'Member' ? null : DETAILS_WORDS.edit;
  const words =
    said == null
      ? { says: details.name, line: details.contactAddress }
      : said.kind === 'saved'
        ? { says: DETAILS_WORDS.savedSays, line: said.words }
        : { says: OWNERSHIP_WORDS.transferred(said.to), line: OWNERSHIP_WORDS.transferredLine };

  return { ...words, said: said != null, lock, step };
}

export function changesThings(role: Role, hold: Hold | null): boolean {
  return role !== 'Member' && hold == null;
}

export type OwnershipStep = 'transfer' | 'leave' | 'delete';

export function ownershipSteps(role: Role): OwnershipStep[] {
  return role === 'Owner' ? ['transfer', 'leave', 'delete'] : ['leave'];
}

export const SEND_MS = 500;
export const LOADING_MS = 8000;
export const RETRY_MS = 1500;

export const SAMPLE_DETAILS: OrganisationDetails = {
  name: ORG,
  countryCode: 'GB',
  contactAddress: 'hello@ire.events',
  currency: 'GBP',
  timezone: 'Europe/London',
  locale: 'en',
};

export const MALFORMED_CONTACT = 'hello@ireevents';

export const SHOWN_IN = 'en';

export const LANGUAGE_NAMES: Record<string, string> = {
  'languageNames.en': 'English',
  'languageNames.es': 'Spanish',
  'languageNames.fr': 'French',
  'languageNames.pt': 'Portuguese',
};

const LANGUAGE_IN_SENTENCE: Record<string, string> = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  pt: 'Portuguese',
};

export interface Choice {
  code: string;
  name: string;
}

let made: Record<Picked, readonly Choice[]> | null = null;

export function choicesOf(field: Picked): readonly Choice[] {
  made ??= {
    countryCode: countryChoices(SHOWN_IN),
    currency: currencyChoices(SAMPLE_DETAILS.currency, SHOWN_IN, DETAILS_WORDS.currencyRetired),
    timezone: withCurrent(
      ZONE_LISTS.en.map((zone) => zone.id),
      SAMPLE_DETAILS.timezone,
    ).map((zone) => ({ code: zone, name: heldZoneName(zone, ZONE_LISTS.en) })),
    locale: languageChoices((key) => LANGUAGE_NAMES[key] ?? key),
  };

  return made[field];
}

export function choiceName(field: Picked, code: string): string {
  if (field === 'timezone') return heldZoneName(code, ZONE_LISTS.en);

  return choicesOf(field).find((choice) => choice.code === code)?.name ?? code;
}

export const PICKERS: Record<Picked, { search: string }> = {
  countryCode: { search: 'Search countries' },
  currency: { search: 'Search currencies' },
  timezone: { search: 'Search time zones' },
  locale: { search: 'Search languages' },
};

export function detailProblem(field: OrganisationField, value: string): string | null {
  const problem = organisationProblem(field, value);

  return problem == null ? null : DETAILS_WORDS[problem];
}

export function detailProblems(
  values: OrganisationDetails,
): Partial<Record<OrganisationField, string>> {
  return Object.fromEntries(
    ORGANISATION_FIELDS.flatMap((field) => {
      const problem = detailProblem(field, values[field]);

      return problem == null ? [] : [[field, problem]];
    }),
  );
}

export function changeCount(saved: OrganisationDetails, values: OrganisationDetails): number {
  return Object.keys(organisationChanges(saved, values)).length;
}

export function savedWords(locale: string, savedLocale: string): string {
  return locale === savedLocale
    ? DETAILS_WORDS.saved
    : DETAILS_WORDS.savedLanguage(LANGUAGE_IN_SENTENCE[locale] ?? locale);
}

export function discardTitle(changes: number): string {
  return changes > 1 ? 'Discard your changes?' : 'Discard your change?';
}

export const DOMAINS_MOST = 5;

export function domainsFoot(listed: number): string {
  return listed >= DOMAINS_MOST
    ? `${DOMAIN_WORDS.lead} ${DOMAIN_WORDS.full(DOMAINS_MOST)}`
    : DOMAIN_WORDS.lead;
}

export function domainLine(domain: Domain, added: string | null): string {
  if (domain.stopped) return DOMAIN_WORDS.stoppedBody(domain.name);

  return domain.name === added ? DOMAIN_WORDS.added : DOMAIN_WORDS.working;
}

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

export function isPublicDomain(domain: string): boolean {
  return PUBLIC_DOMAINS.has(domain);
}

export function domainProblem(typed: string): string | null {
  const problem = companyDomainProblem(typed);

  if (problem == null) return null;

  return problem === 'blank' ? DOMAIN_WORDS.blank(YOUR_DOMAIN) : DOMAIN_WORDS.shape(YOUR_DOMAIN);
}

/** What the API refuses once it is sent: a full list, a domain listed already, a public one, one that is not yours. */
export function domainRefusal(typed: string, listed: readonly Domain[]): string | null {
  const domain = normaliseDomain(typed);

  if (listed.length >= DOMAINS_MOST) return DOMAIN_WORDS.full(DOMAINS_MOST);
  if (listed.some((one) => one.name === domain)) return DOMAIN_WORDS.listed(domain);
  if (PUBLIC_DOMAINS.has(domain)) return DOMAIN_WORDS.publicDomain;
  if (domain !== YOUR_DOMAIN) return DOMAIN_WORDS.notYours;

  return null;
}

const LINK_KEYS = ['7f3k9q', 'm2w8xd', 'q9h4tz', 'c6r1vb', 'x3n7pk'] as const;

export function requestLink(made: number): string {
  return `https://soirely.app/join/r/${LINK_KEYS[made % LINK_KEYS.length]}`;
}

/** sc-29859's three words for the sample's roles: Administrator is an Admin, every other role a Member. */
function threeRoles(role: string): Role {
  return role === 'Owner'
    ? 'Owner'
    : role === 'Admin' || role === 'Administrator'
      ? 'Admin'
      : 'Member';
}

export interface Candidate {
  name: string;
  role: Role;
}

export const CANDIDATES: readonly Candidate[] = samplePeople()
  .filter((person) => person.status === 'active' && person.role != null && person.role !== 'Owner')
  .map((person) => ({ name: person.name, role: threeRoles(person.role ?? '') }));

export type TransferField = 'owner' | 'password' | 'code';
export type TransferProblems = Partial<Record<TransferField, string>>;

export interface TransferWords {
  transfer: string;
  transferVerb: string;
  transferBody: string;
  newOwner: string;
  ownerBlank: string;
  password: string;
  passwordBlank: string;
  passwordWrong: string;
  passwordWhy: string;
  code: string;
  codeHelp: string;
  codeBlank: string;
  codeWrong: string;
  theNewOwner: string;
  bothEmailed(name: string): string;
  role(role: Role): string;
  discardTitle(changes: number): string;
  discardLine: string;
  keepEditing: string;
  discard: string;
}

export const TRANSFER_WORDS: TransferWords = {
  ...OWNERSHIP_WORDS,
  role: (role) => role,
  discardTitle,
  discardLine: 'You stay the owner.',
  keepEditing: 'Keep editing',
  discard: 'Discard',
};

/** The product's own words for the same dialog, in the language `t` is in. */
export function transferWordsIn(t: TFunction): TransferWords {
  return {
    transfer: t('ownership.transfer'),
    transferVerb: t('generalDesk.transferVerb'),
    transferBody: t('ownership.transferBody', { organisation: ORG }),
    newOwner: t('ownership.newOwner'),
    ownerBlank: t('ownership.ownerBlank'),
    password: t('ownership.password'),
    passwordBlank: t('ownership.passwordBlank'),
    passwordWrong: t('ownership.passwordWrong'),
    passwordWhy: t('ownership.passwordWhy', { organisation: ORG }),
    code: t('waysCard.code'),
    codeHelp: t('waysCard.codeHelp'),
    codeBlank: t('waysCard.codeBlank'),
    codeWrong: t('waysCard.codeWrong'),
    theNewOwner: t('ownership.theNewOwner'),
    bothEmailed: (name) => t('ownership.bothEmailed', { name }),
    role: (role) => t(ROLE_KEYS[role]),
    discardTitle: (count) => t('generalDesk.discard', { count }),
    discardLine: t('generalDesk.discardTransfer'),
    keepEditing: t('generalDesk.keepEditing'),
    discard: t('generalDesk.discardVerb'),
  };
}

const ROLE_KEYS = {
  Owner: 'roles.owner',
  Admin: 'roles.administrator',
  Member: 'roles.member',
} as const;

/** The code is checked only once the server has asked for it (sc-18959). */
export function transferProblems(
  owner: string | null,
  password: string,
  code: string | null,
  words = TRANSFER_WORDS,
): TransferProblems {
  return {
    ...(owner == null && { owner: words.ownerBlank }),
    ...(password === '' && { password: words.passwordBlank }),
    ...(code != null && code.trim() === '' && { code: words.codeBlank }),
  };
}

/** The sample server: the password first, then, with two-factor on, it asks for a code before it checks one. */
export function transferRefusal(
  password: string,
  code: string | null,
  words = TRANSFER_WORDS,
): TransferProblems | 'codeAsked' {
  if (password !== SAMPLE.password) return { password: words.passwordWrong };
  if (code == null) return 'codeAsked';
  const typed = code.replaceAll(/\s/gu, '').toLowerCase();
  if (typed !== SAMPLE.authenticator && typed !== SAMPLE.recovery) return { code: words.codeWrong };

  return {};
}

export const DELETE_COUNTS = { events: 4, guests: 512, members: 8 } as const;
export const RESTORE_DAYS = 30;
export const MISTYPED = 'Ire events';

const NOUNS = {
  events: ['event', 'events'],
  guests: ['guest', 'guests'],
  members: ['member', 'members'],
} as const;

export function countsLine(locale: string): string {
  const plural = new Intl.PluralRules(locale);
  const number = new Intl.NumberFormat(locale);
  const each = (kind: keyof typeof NOUNS) => {
    const count = DELETE_COUNTS[kind];
    const [one, other] = NOUNS[kind];

    return `${number.format(count)} ${plural.select(count) === 'one' ? one : other}`;
  };

  return `${each('events')}, ${each('guests')} and ${each('members')} are deleted with it.`;
}

/** Thirty days on in London, named as the server names the zone on that date (GMT or BST), the time as the API writes it: Friday, Dec 4 at 10:15 GMT. */
export function restoreDeadline(now: Date, locale: string): string {
  const timeZone = SAMPLE_DETAILS.timezone;
  const at = new Date(now.getTime() + RESTORE_DAYS * 24 * 60 * 60 * 1000);
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone,
  });
  return `${day.format(at)} at ${writtenTime(at, locale, timeZone)} ${shortTimeZoneName(at, 'Europe/London')}`;
}

export function deleteBody(now: Date, locale: string, counts = countsLine(locale)): string {
  return `${counts} ${OWNERSHIP_WORDS.deleteWindow(restoreDeadline(now, locale))}`;
}

export function nameMatches(typed: string, organisation: string = ORG): boolean {
  return typedNameMatches(typed, organisation);
}

function general(
  state: string | undefined,
  name: string,
  viewer: Viewer = VIEWERS.folake,
): DemoLink {
  return { to: settingsPath('general', viewer, state), name };
}

function notice(which: string, name: string): DemoLink {
  return { to: `${settingsPath('general', VIEWERS.julien)}&notice=${which}`, name };
}

export const GENERAL_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The page',
    states: [
      general(undefined, 'Owner'),
      general(undefined, 'Admin, no transfer or delete', VIEWERS.julien),
      general(undefined, 'Member, read only', VIEWERS.ana),
      general('heldTwoFactor', 'Admin, held until two-factor', VIEWERS.julien),
      general('heldLinked', 'Admin, held until Google or Apple', VIEWERS.julien),
    ],
  },
  {
    name: 'The sign-in rules’ notices, above the title row (#87355)',
    states: [
      notice('due', 'Two-factor due by a date'),
      notice('unlinked', 'Read-only until you link Google or Apple'),
      notice('gate', 'Two-factor required, with Not now'),
      notice('changed', 'Sign-in rules changed, with Close this notice'),
      notice('gate,changed&offline', 'Offline, then two notices'),
    ],
  },
  {
    name: 'Editing the details',
    states: [
      general('edit', 'Organisation details'),
      general('contactError', 'After Save, the contact address'),
      general('currency', 'The currency list'),
      general('language', 'The language list'),
      general('saved', 'Saved'),
      general(
        'countryNotAvailable',
        'The country changed to Cuba: not available (sc-150613, sc-158854)',
      ),
      general('countryNotAvailableSaved', 'Cuba, Save pressed: nothing sent'),
      general('countryKept', 'Already in Cuba: no line, saves'),
    ],
  },
  {
    name: 'The time zone list: Account’s row, search by country, offset and former name (sc-125903)',
    states: ZONE_STATES_LIST.map((state) => general(state, ZONE_STATES[state].name)),
  },
  {
    name: 'Joining',
    states: [
      general('addDomain', 'Add a domain'),
      general('removeDomain', 'Remove ire.events'),
      general('domainStopped', 'A domain stopped'),
      general('domainBoth', 'ire.events on both lists: Proved'),
      general('cardsLoading', 'Domains loading, the link not loaded'),
      general('replaceLink', 'Replace the link'),
      general('linkOff', 'The link turned off'),
    ],
  },
  {
    name: 'Ownership and leaving',
    states: [
      general('transfer', 'Transfer ownership'),
      general('previewTransfer', 'Transfer, site in preview (sc-202137)'),
      general('previewTransferWrong', 'The same, a wrong password (sc-202137)'),
      general('transferred', 'Transferred'),
      general('onlyOwner', 'Leave, the only owner'),
      general('leave', 'Leave, a member who leads 2 events: Nobody first', VIEWERS.ana),
      general('leaveMenu', 'Leave, the menu open', VIEWERS.ana),
      general('leavePicked', 'Leave, Julien Moreau picked', VIEWERS.ana),
      general('leaveSending', 'Leave, Leaving…', VIEWERS.ana),
      general('leaveFailed', 'Leave, Leaving did not work', VIEWERS.ana),
      general('leaveNoWork', 'Leave, a member who leads nothing', VIEWERS.ana),
      general('leaveOne', 'Leave, a member who leads 1 event', VIEWERS.ana),
      general('leaveChecking', 'Leave, the row checking what you lead', VIEWERS.ana),
      general('leaveLoadFailed', 'Leave, the work list failed: Try again in the body', VIEWERS.ana),
      general('leave', 'Leave, an admin who leads nothing', VIEWERS.julien),
      general('delete', 'Delete, the name mistyped'),
      general('deleteUncounted', 'Delete, not counted'),
      general('deleteOnlyOwner', 'Delete, the only owner'),
      general('deleteOnlyOwnerMistyped', 'Delete, the only owner, the name mistyped'),
      general('deleteOnlyOwnerUncounted', 'Delete, the only owner, not counted'),
    ],
  },
];
