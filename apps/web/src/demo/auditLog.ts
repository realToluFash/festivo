import { shortTimeZoneName } from '@soirely/domain';

import { CLOCK, ORG, dayOf } from './dataControl.ts';
import { writtenTime } from './clock.ts';
import { type ReaderZone } from './dataSettings.ts';
import { SAMPLE } from './rules.ts';
import { VIEWERS } from './settings.ts';
import { areaPath } from './handoff.ts';
import { guestsAt } from './guests.ts';
import { LIBRARY_PATH } from './menuLibrary.ts';
import {
  type CreditRecord,
  balanceWords,
  creditRows,
  creditWhat,
  supportWords,
} from './auditCredits.ts';
import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';

/** sc-611's six with sc-71986's six and sc-114856's two between them, in the AC's order. */
export const TYPES = [
  'Events',
  'Event access',
  'Guests',
  'Menu',
  'Seating',
  'Messages',
  'Service',
  'Schedule',
  'Staff',
  'Budget',
  'Members and invitations',
  'Sign-in and security',
  'Organisation',
  'Audit log',
] as const;

export type EntryType = (typeof TYPES)[number];

export const TYPE_LANGS = ['en', 'es', 'fr', 'pt'] as const;
export type TypeLang = (typeof TYPE_LANGS)[number];

const SECTIONS = {
  Guests: 'guests',
  Menu: 'menu',
  Seating: 'seating',
  Messages: 'messages',
  Service: 'service',
  Schedule: 'schedule',
  Staff: 'staff',
  Budget: 'budget',
} as const satisfies Partial<Record<EntryType, keyof typeof en.eventNav>>;

const sectionWords = (nav: Record<(typeof SECTIONS)[keyof typeof SECTIONS], string>) =>
  Object.fromEntries(Object.entries(SECTIONS).map(([type, key]) => [type, nav[key]])) as Record<
    keyof typeof SECTIONS,
    string
  >;

/** The event's sections' own words (eventNav); sc-611's six outside English are proposals for the linguist. */
export const TYPE_WORDS: Record<TypeLang, Record<EntryType, string>> = {
  en: Object.fromEntries(TYPES.map((type) => [type, type])) as Record<EntryType, string>,
  es: {
    Events: 'Eventos',
    'Event access': 'Acceso a eventos',
    ...sectionWords(es.eventNav),
    'Members and invitations': 'Miembros e invitaciones',
    'Sign-in and security': 'Inicio de sesión y seguridad',
    Organisation: 'Organización',
    'Audit log': 'Registro de auditoría',
  },
  fr: {
    Events: 'Événements',
    'Event access': 'Accès aux événements',
    ...sectionWords(fr.eventNav),
    'Members and invitations': 'Membres et invitations',
    'Sign-in and security': 'Connexion et sécurité',
    Organisation: 'Organisation',
    'Audit log': 'Journal d’audit',
  },
  pt: {
    Events: 'Eventos',
    'Event access': 'Acesso a eventos',
    ...sectionWords(pt.eventNav),
    'Members and invitations': 'Membros e convites',
    'Sign-in and security': 'Início de sessão e segurança',
    Organisation: 'Organização',
    'Audit log': 'Registo de auditoria',
  },
};

/** The menu's first row, as the product's own auditLog.allTypes reads it. */
export const ALL_TYPES: Record<TypeLang, string> = {
  en: en.auditLog.allTypes,
  es: es.auditLog.allTypes,
  fr: fr.auditLog.allTypes,
  pt: pt.auditLog.allTypes,
};

export interface Entry {
  id: string;
  at: string;
  what: string;
  who: string;
  type: EntryType;
  action: string;
  reference: string;
  /** What inside the organisation it was done to (an event, its section, a guest, a dish), linked while it exists; none for the organisation itself, as the API gives none (sc-121073). */
  on?: { name: string; link?: string; gone?: boolean };
  /** The event it belongs to, for the Event filter; an organisation's dish has none. */
  event?: string;
  /** One line per field the edit changed, in the product's order (sc-170306: Name, Served at, Choose by). */
  changes?: string | readonly string[];
  /** What an entry recorded beside any change, each a row of its own: an export's format, filters and count, or a plan change's reason. */
  recorded?: readonly { label: string; value: string }[];
  address?: string;
  device?: string;
  /** Support's grants and credit backs (sc-169428): the line, the balance and the reasons are read from what the entry recorded, in the reader's language. */
  credits?: CreditRecord;
  /** Accepted from an assistant proposal (sc-3985's entry names the person and that the assistant proposed it); the interaction's id stays in the API and the export, never on screen. */
  assisted?: true;
}

export const SYSTEM = 'System';
export const SUPPORT = 'Soirely support';
export const PEOPLE = [
  { name: VIEWERS.folake.name, email: VIEWERS.folake.id, left: false },
  { name: VIEWERS.julien.name, email: VIEWERS.julien.id, left: false },
  { name: 'Priya Shah', email: 'priya@ire.events', left: false },
  { name: VIEWERS.ana.name, email: VIEWERS.ana.id, left: false },
  { name: 'Tom Becker', email: 'tom.becker@gmail.com', left: false },
  { name: 'Marta Silva', email: 'marta.silva@ire.events', left: true },
] as const;

export const EVENTS = [
  { name: 'Adaeze & Tunde’s wedding', id: 'evt-wed-4' },
  { name: 'Ireti at 40', id: 'evt-ireti-2' },
  { name: 'Tola & Seun’s wedding', id: null },
] as const;

const WEDDING = 'Adaeze & Tunde’s wedding';
const WEDDING_ID = 'evt-wed-4';
/** The floor lead's Service, where service is started and each course fired (sc-4009). */
const SERVICE_LINK = '/demo/service-fire?state=started';
const section = (
  type: EntryType,
  area: 'guests' | 'menu' | 'seating' | 'messages' | 'schedule' | 'staff' | 'budget',
) => ({
  name: `${WEDDING} · ${type}`,
  link: areaPath(WEDDING_ID, area),
});
const FOLAKE = VIEWERS.folake.name;
const JULIEN = VIEWERS.julien.name;
const ADDRESS = '203.0.113.17';
const OUTAGE = 'Goodwill after the outage on Oct 13, ticket 4248';
const TWICE = 'Pack bought twice, ticket 4252';
const SMS_OUTAGE = 'SMS outage on Oct 14, ticket 4256';

const credit = (id: string, at: string, record: CreditRecord, reference: string): Entry => ({
  id,
  at,
  what: creditWhat(record),
  who: SUPPORT,
  type: 'Organisation',
  action: `organisation.credits_${record.action}`,
  reference,
  changes: balanceWords(record),
  recorded: creditRows(record),
  credits: record,
});

/** Newest first, as the boards list them; the seconds, codes and references the spec leaves out are the sample's. */
export const ENTRIES: readonly Entry[] = [
  {
    id: 'exported',
    at: '2026-10-19T11:42:09+01:00',
    what: 'Exported the audit log',
    who: FOLAKE,
    type: 'Audit log',
    action: 'audit_log.exported',
    reference: '7c3e9a14-2b6d-4f81-9e05-d8a1f62b3c47',
    recorded: [
      { label: 'Format', value: 'CSV' },
      { label: 'Filters', value: 'Person: Priya Shah · Type: Event access' },
      { label: 'Entries', value: '3' },
    ],
  },
  {
    id: 'download',
    at: '2026-10-19T10:05:31+01:00',
    what: `Downloaded ${ORG}’s data`,
    who: FOLAKE,
    type: 'Organisation',
    action: 'organisation.export_downloaded',
    reference: '5b0e2d71-8c4a-4f3e-b1d9-2e6a7c90f413',
  },
  {
    id: 'asked',
    at: '2026-10-19T09:30:08+01:00',
    what: `Asked for an export of ${ORG}’s data`,
    who: FOLAKE,
    type: 'Organisation',
    action: 'organisation.export_requested',
    reference: '9e47c1a2-3d5f-4b80-a6e2-71c9f0d84b26',
  },
  {
    id: 'access',
    at: '2026-10-19T08:15:52+01:00',
    what: 'Added Tom Becker to Adaeze & Tunde’s wedding as Can check guests in',
    who: 'Priya Shah',
    type: 'Event access',
    action: 'event_access.granted',
    reference: '2f8a6c03-71e4-4d9b-8c5a-0b3e9f6d1a72',
    on: { name: WEDDING, link: `/demo/events/${WEDDING_ID}` },
    event: WEDDING,
  },
  {
    id: 'courseFired',
    at: '2026-10-18T20:05:44+01:00',
    what: 'Fired a course',
    who: 'Priya Shah',
    type: 'Service',
    action: 'service.fired',
    reference: '4b7e2a91-0c5d-4f38-9a16-e3d8b5c7f204',
    on: { name: `${WEDDING} · Service`, link: SERVICE_LINK },
    event: WEDDING,
  },
  {
    id: 'skipped',
    at: '2026-10-18T19:42:09+01:00',
    what: 'Skipped Toasts during the event',
    who: 'Priya Shah',
    type: 'Schedule',
    action: 'run_of_show.item_skipped',
    reference: '8c2e5f17-4a9b-4d36-b0e8-1f7a3c6d92e5',
    on: section('Schedule', 'schedule'),
    event: WEDDING,
  },
  {
    id: 'messageSent',
    at: '2026-10-18T17:30:18+01:00',
    what: 'Sent a message to the guests',
    who: JULIEN,
    type: 'Messages',
    action: 'guest_message.sent',
    reference: 'e2a9c4f7-6b13-4d85-8f0a-1c7d3b5e9a62',
    on: section('Messages', 'messages'),
    event: WEDDING,
  },
  {
    id: 'floorLead',
    at: '2026-10-18T16:10:31+01:00',
    what: 'Chose the floor lead',
    who: 'Priya Shah',
    type: 'Staff',
    action: 'stations.floor_lead_set',
    reference: '3f9d1b6e-7c24-4a85-9e0b-5d8c2a7f1e43',
    on: section('Staff', 'staff'),
    event: WEDDING,
  },
  {
    id: 'budgetLine',
    at: '2026-10-18T14:25:12+01:00',
    what: 'Added Lighting to the budget',
    who: JULIEN,
    type: 'Budget',
    action: 'budget_line.added',
    reference: 'b7a40e2c-1d68-4f93-a5c1-8e2f6b9d0a74',
    on: section('Budget', 'budget'),
    event: WEDDING,
  },
  {
    id: 'seatMoved',
    at: '2026-10-18T12:03:47+01:00',
    what: 'Moved Dr Emeka Nwosu to Table 4',
    who: FOLAKE,
    type: 'Seating',
    action: 'seating.guest_moved',
    reference: '0e6b9c3a-5f12-4d7e-8a49-c3d1f7b2e586',
    on: { name: 'Dr Emeka Nwosu', link: guestsAt(WEDDING_ID, { guest: 'emeka' }) },
    event: WEDDING,
    changes: 'Table: Table 2 → Table 4',
  },
  {
    id: 'guestRemoved',
    at: '2026-10-18T11:20:05+01:00',
    what: 'Removed a guest',
    who: JULIEN,
    type: 'Guests',
    action: 'guest.removed',
    reference: '6d3a8f05-2b71-4e9c-b4d6-7a0e1c5f3b28',
    on: section('Guests', 'guests'),
    event: WEDDING,
  },
  {
    id: 'courseChanged',
    at: '2026-10-18T10:15:36+01:00',
    what: 'Changed the course Starter',
    who: JULIEN,
    type: 'Menu',
    action: 'menu.course_changed',
    reference: '2a6f9c14-7e3b-4d58-b0a2-c9e1d4f7b386',
    on: section('Menu', 'menu'),
    event: WEDDING,
    changes: ['Served at: 19:30 → 20:30', 'Choose by: Mar 15, 2027 → Mar 14, 2027'],
  },
  {
    id: 'guestGone',
    at: '2026-10-18T09:48:55+01:00',
    what: 'Changed a guest’s needs',
    who: JULIEN,
    type: 'Guests',
    action: 'guest.needs_changed',
    reference: 'f1c7e4a9-8d35-4b02-9f6e-2a5b8d1c7e30',
    on: { name: 'A guest', gone: true },
    event: WEDDING,
  },
  {
    id: 'dish',
    at: '2026-10-18T08:30:22+01:00',
    what: `Added Jollof rice to ${ORG}’s dishes`,
    who: FOLAKE,
    type: 'Menu',
    action: 'dish.added',
    reference: '9b5f2d8e-6a13-4c7f-a0d4-e8c3b1f6a952',
    on: { name: 'Jollof rice', link: LIBRARY_PATH },
  },
  {
    id: 'retention',
    at: '2026-10-17T14:20:03+01:00',
    what: 'Turned on deleting guest data 90 days after an event',
    who: FOLAKE,
    type: 'Organisation',
    action: 'organisation.retention_changed',
    reference: 'd61b9e4f-0a27-4c83-9f15-6e8d2b7a3c50',
    changes: 'Delete guest data after an event: Off → 90 days',
  },
  {
    id: 'live',
    at: '2026-10-17T09:12:44+01:00',
    what: 'Made Ireti at 40 live',
    who: FOLAKE,
    type: 'Events',
    action: 'event.made_live',
    reference: 'c41e9a7b-2f6d-4b1e-9a53-7d0e6c2b8f14',
    on: { name: 'Ireti at 40', link: '/demo/events/evt-ireti-2' },
    event: 'Ireti at 40',
    changes: 'Live: Off → On',
  },
  {
    id: 'invited',
    at: '2026-10-16T18:05:17+01:00',
    what: 'Invited nnamdi.eze@ire.events as Member',
    who: JULIEN,
    type: 'Members and invitations',
    action: 'invitation.created',
    reference: '7a3d5e90-b6c1-4f28-8d47-c0e2a19f6b35',
  },
  {
    id: 'signIn',
    at: '2026-10-16T16:48:26+01:00',
    what: 'Changed the sign-in rules: everyone needs two-factor',
    who: FOLAKE,
    type: 'Sign-in and security',
    action: 'sign_in_rules.changed',
    reference: '0c9f2b18-4e6a-4d73-b25e-8a1f7d3c6e09',
    changes: 'Everyone needs two-factor: Off → On',
    address: ADDRESS,
    device: 'Safari on macOS',
  },
  {
    id: 'domainAdded',
    at: '2026-10-16T16:45:09+01:00',
    what: 'Added ireevents.com to Email domains',
    who: JULIEN,
    type: 'Sign-in and security',
    action: 'email_domain.added',
    reference: 'e83a7f25-6b9d-4c10-a4e8-3f5b2d0c9a61',
    address: ADDRESS,
  },
  {
    id: 'assistantOn',
    at: '2026-10-16T12:30:18+01:00',
    what: 'Turned the assistant on',
    who: FOLAKE,
    type: 'Organisation',
    action: 'organisation.assistant_changed',
    reference: '6f1c8a3e-4b27-4d95-8e0a-b3d7c2f91e64',
    changes: 'Assistant: Off → On',
  },
  {
    id: 'held',
    at: '2026-10-16T11:05:40+01:00',
    what: 'Held back Tola & Seun’s wedding from deleting guest data',
    who: JULIEN,
    type: 'Organisation',
    action: 'organisation.retention_held',
    reference: '4d2c8e6a-9f17-4b35-8e0d-a7b1c3f59e28',
    on: { name: 'Tola & Seun’s wedding' },
    event: 'Tola & Seun’s wedding',
  },
  {
    id: 'created',
    at: '2026-10-16T10:40:12+01:00',
    what: 'Created Tola & Seun’s wedding',
    who: 'Priya Shah',
    type: 'Events',
    action: 'event.created',
    reference: '1d7b4e92-5a38-4c06-b9f1-e2a8c6d3f057',
    on: { name: 'Tola & Seun’s wedding' },
    event: 'Tola & Seun’s wedding',
    assisted: true,
  },
  {
    id: 'createdLeft',
    at: '2026-10-16T10:02:47+01:00',
    what: 'Created Ireti at 40',
    who: 'Marta Silva',
    type: 'Events',
    action: 'event.created',
    reference: '8e2c5a17-3f90-4b6d-a4e1-7c9b0d2f6a38',
    on: { name: 'Ireti at 40', link: '/demo/events/evt-ireti-2' },
    event: 'Ireti at 40',
    assisted: true,
  },
  {
    id: 'planChanged',
    at: '2026-10-16T09:20:14+01:00',
    what: `Changed the plan of ${ORG}`,
    who: SUPPORT,
    type: 'Organisation',
    action: 'organisation.plan_changed',
    reference: '3b8e1f6a-0c4d-4a92-b7e5-6d2f9a1c8e07',
    changes: 'Plan: Free → Enterprise',
    recorded: [{ label: 'Reason', value: 'QA retest' }],
  },
  {
    id: 'overrideEnded',
    at: '2026-10-15T23:59:00Z',
    what: `An override for ${ORG} ended`,
    who: SYSTEM,
    type: 'Organisation',
    action: 'organisation.override_lapsed',
    reference: '5c7d2e90-8a1b-4f36-b0e4-2d9f6c1a7b58',
    changes: 'Live events: 4 → 2',
  },
  credit(
    'creditBackApproved',
    '2026-10-15T09:40:12Z',
    { action: 'credit_back_approved', credits: 15_000, balance: [996, 15_996], reason: SMS_OUTAGE },
    'a3d9e1f7-5c28-4b64-9e0a-7f2c8d1b6e45',
  ),
  credit(
    'creditBackAsked',
    '2026-10-15T09:00:41Z',
    { action: 'credit_back_asked', credits: 15_000, balance: [996, 996], reason: SMS_OUTAGE },
    '91c4f2a8-6d07-4e3b-8a5f-d2e9b1c7f063',
  ),
  credit(
    'creditedBack',
    '2026-10-15T08:30:05Z',
    {
      action: 'credited_back',
      credits: 400,
      balance: [596, 996],
      reason: 'WhatsApp messages failed on Oct 14, ticket 4255',
    },
    '6e2b8f04-9d13-4a7c-b5e1-0c4f7a2d9b86',
  ),
  credit(
    'grantWithdrawn',
    '2026-10-14T10:08:33Z',
    { action: 'grant_withdrawn', credits: 12_000, balance: [596, 596], reason: TWICE },
    'c8f1a6d2-3e7b-4f95-a0c4-9b2e5d8f1a37',
  ),
  credit(
    'grantAskedTwice',
    '2026-10-14T10:00:19Z',
    { action: 'grant_asked', credits: 12_000, balance: [596, 596], reason: TWICE },
    '5f8a2c6e-0b49-4d71-9c3e-a7d1f4b8e296',
  ),
  credit(
    'granted',
    '2026-10-14T09:12:50Z',
    { action: 'granted', credits: 500, balance: [96, 596], reason: OUTAGE },
    '2d7c4e91-8b5a-4f03-9e6d-1a3f8c0b7e52',
  ),
  credit(
    'grantDeclined',
    '2026-10-14T09:05:27Z',
    {
      action: 'grant_declined',
      credits: 15_000,
      balance: [96, 96],
      reason: OUTAGE,
      declinedBecause: 'More than the outage cost. Grant 500 instead.',
    },
    'f4b0c7e3-1a96-4d28-8c5f-6e9d2b7a0f14',
  ),
  credit(
    'grantAsked',
    '2026-10-14T08:20:03Z',
    { action: 'grant_asked', credits: 15_000, balance: [96, 96], reason: OUTAGE },
    'e7a3d1b9-4c62-4f08-b5d4-3c8f0e6a2b91',
  ),
  credit(
    'grantedOne',
    '2026-10-09T08:12:36Z',
    {
      action: 'granted',
      credits: 1,
      balance: [95, 96],
      reason: 'Rounding after a refund, ticket 4190',
    },
    '0b5e9c27-4f8d-4a13-b7e6-2c1d9f4a8e70',
  ),
  {
    id: 'proved',
    at: '2026-10-06T11:02:00+01:00',
    what: 'Proved ire.events',
    who: SYSTEM,
    type: 'Sign-in and security',
    action: 'email_domain.proved',
    reference: 'a95f0c3e-2d81-4e6b-9c7a-1b8e4d2f0c37',
  },
  {
    id: 'deleted',
    at: '2026-10-06T10:40:22+01:00',
    what: 'Deleted Bisi & Kola’s engagement',
    who: JULIEN,
    type: 'Events',
    action: 'event.deleted',
    reference: '6f1e3b9d-c4a7-4082-b6f5-9d2a0e7c8b14',
    on: { name: 'Bisi & Kola’s engagement', gone: true },
    event: 'Bisi & Kola’s engagement',
  },
];

export interface Filters {
  person: string | null;
  type: EntryType | null;
  event: string | null;
  from: string;
  to: string;
}

export const NO_FILTERS: Filters = { person: null, type: null, event: null, from: '', to: '' };

export const AUDIT_WORDS = {
  title: 'Audit log',
  says: `Who did what in ${ORG}`,
  line: 'Kept for 365 days. Nobody can change or delete an entry.',
  exportStep: 'Export these entries',
  anyone: 'Anyone',
  allTypes: 'All types',
  allEvents: 'All events',
  lastYear: 'Last 365 days',
  person: 'Person',
  type: 'Type',
  event: 'Event',
  clear: 'Clear filters',
  noMatch: 'No entry matches these filters.',
  dates: 'Dates',
  from: 'From',
  to: 'To',
  apply: 'Apply',
  backwards: 'The start date must be on or before the end date.',
  entry: 'Entry',
  done: 'Done',
  when: 'When',
  who: 'Who',
  what: 'What',
  on: 'On',
  changes: 'Changes',
  typeAndAction: 'Type and action',
  address: 'Network address',
  device: 'Device',
  reference: 'Reference',
  fixed: 'Nobody can change or delete an entry.',
  gone: 'no longer exists',
  left: 'left',
  assisted: 'Proposed by the assistant',
  format: 'Format',
  export: 'Export',
  exportLine: 'Up to 10,000 entries download at once. More are prepared, and we email you a link.',
  preparing: 'Preparing your export',
  preparingLine: `We’ll email ${SAMPLE.email} a link when it’s ready. It downloads only for you, signed in, for 24 hours.`,
  tooMany: 'More than 1,000,000 entries match. Narrow the filters, then export again.',
  locked: 'Available on Enterprise',
  lockedLine: `See who did what in ${ORG}, for 365 days, and export it.`,
  loading: 'Loading the audit log…',
  failed: 'We could not load the audit log.',
} as const;

/** sc-142905's line, on the row and under Who in Entry; es, fr and pt are drafts for the linguist. */
export const ASSISTED_WORDS: Record<TypeLang, string> = {
  en: AUDIT_WORDS.assisted,
  es: 'Propuesto por el asistente',
  fr: 'Proposé par l’assistant',
  pt: 'Proposto pelo assistente',
};

/** The row's and Entry's line: a credits entry's from what it recorded, in the reader's language; any other as the API wrote it. */
export function whatOf(entry: Entry, lang: TypeLang = 'en'): string {
  return entry.credits == null ? entry.what : creditWhat(entry.credits, lang);
}

export function whoOf(entry: Entry, lang: TypeLang = 'en'): string {
  return entry.who === SUPPORT ? supportWords(lang) : entry.who;
}

export const FORMATS = ['CSV', 'JSON Lines'] as const;
export type Format = (typeof FORMATS)[number];

export const AT_ONCE = 10_000;
export const AT_MOST = 1_000_000;

/** Up to 10,000 download at once; up to a million are prepared and emailed; more start nothing. */
export function exportOutcome(count: number): 'download' | 'prepare' | 'tooMany' {
  if (count <= AT_ONCE) return 'download';

  return count <= AT_MOST ? 'prepare' : 'tooMany';
}

export function downloading(format: Format): string {
  return `Downloading the audit log as ${format}.`;
}

/** The day an instant falls on in the reader's zone, as YYYY-MM-DD. */
export function dayIn(at: string, zone: ReaderZone): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone ?? 'UTC' }).format(new Date(at));
}

export function datesFault(from: string, to: string): string | null {
  return from !== '' && to !== '' && from > to ? AUDIT_WORDS.backwards : null;
}

export function matching(
  entries: readonly Entry[],
  filters: Filters,
  zone: ReaderZone = 'Europe/London',
): Entry[] {
  return entries.filter(
    (entry) =>
      (filters.person == null || entry.who === filters.person) &&
      (filters.type == null || entry.type === filters.type) &&
      (filters.event == null || entry.event === filters.event) &&
      (filters.from === '' || dayIn(entry.at, zone) >= filters.from) &&
      (filters.to === '' || dayIn(entry.at, zone) <= filters.to),
  );
}

export function filtered(filters: Filters): boolean {
  return (
    filters.person != null ||
    filters.type != null ||
    filters.event != null ||
    filters.from !== '' ||
    filters.to !== ''
  );
}

export interface Day {
  day: string;
  heading: string;
  entries: Entry[];
}

/** The entries by day, newest first, today's heading saying so. */
export function byDay(entries: readonly Entry[], locale: string, zone: ReaderZone): Day[] {
  const today = dayIn(CLOCK.now, zone);
  const days: Day[] = [];

  for (const entry of entries) {
    const day = dayIn(entry.at, zone);
    const last = days.at(-1);

    if (last?.day === day) last.entries.push(entry);
    else
      days.push({
        day,
        heading:
          day === today
            ? `Today · ${dayOf(entry.at, locale, zone)}`
            : dayOf(entry.at, locale, zone),
        entries: [entry],
      });
  }

  return days;
}

export function timeOf(entry: Entry, locale: string, zone: ReaderZone): string {
  return writtenTime(entry.at, locale, zone ?? 'UTC');
}

export function rangeWords(filters: Pick<Filters, 'from' | 'to'>, locale: string): string {
  if (filters.from === '' && filters.to === '') return AUDIT_WORDS.lastYear;

  const day = (date: string) =>
    new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
      new Date(`${date}T00:00Z`),
    );

  return `${filters.from === '' ? '…' : day(filters.from)} to ${filters.to === '' ? '…' : day(filters.to)}`;
}

export interface Fact {
  label: string;
  value: string | readonly string[];
  code?: boolean;
  link?: string;
}

/** An entry's detail: what it records, and only what it records. */
export function factsOf(
  entry: Entry,
  locale: string,
  zone: ReaderZone,
  lang: TypeLang = 'en',
): Fact[] {
  const seconds = String(new Date(entry.at).getUTCSeconds()).padStart(2, '0');
  const stamp = `${dayOf(entry.at, locale, zone, true)} at ${timeOf(entry, locale, zone)}:${seconds} ${shortTimeZoneName(entry.at, zone)}`;
  const person = PEOPLE.find((one) => one.name === entry.who);
  const who = person == null ? whoOf(entry, lang) : `${entry.who} · ${person.email}`;
  const facts: Fact[] = [
    { label: AUDIT_WORDS.when, value: stamp },
    { label: AUDIT_WORDS.who, value: entry.assisted === true ? [who, ASSISTED_WORDS[lang]] : who },
    { label: AUDIT_WORDS.what, value: whatOf(entry, lang) },
  ];

  if (entry.on != null)
    facts.push({
      label: AUDIT_WORDS.on,
      value: entry.on.gone === true ? `${entry.on.name} · ${AUDIT_WORDS.gone}` : entry.on.name,
      ...(entry.on.link == null || entry.on.gone === true ? {} : { link: entry.on.link }),
    });
  const changes = entry.credits == null ? entry.changes : balanceWords(entry.credits, lang);
  if (changes != null) facts.push({ label: AUDIT_WORDS.changes, value: changes });
  for (const row of entry.credits == null
    ? (entry.recorded ?? [])
    : creditRows(entry.credits, lang))
    facts.push(row);
  facts.push({
    label: AUDIT_WORDS.typeAndAction,
    value: `${TYPE_WORDS[lang][entry.type]} · ${entry.action}`,
  });
  if (entry.address != null)
    facts.push({ label: AUDIT_WORDS.address, value: entry.address, code: true });
  if (entry.device != null) facts.push({ label: AUDIT_WORDS.device, value: entry.device });
  facts.push({ label: AUDIT_WORDS.reference, value: entry.reference, code: true });

  return facts;
}

export type AuditMenu = 'person' | 'type' | 'event';

export interface AuditStart {
  load: 'loaded' | 'loading' | 'failed';
  locked: boolean;
  filters: Filters;
  menu: AuditMenu | null;
  dates: { from: string; to: string } | null;
  detail: string | null;
  exporting: 'asking' | 'tooMany' | null;
  preparing: boolean;
  told: string | null;
  lang: TypeLang;
  /** The entry the page opens scrolled to, so a state below the first day starts in view. */
  scrollTo: string | null;
}

export const AUDIT_STATES = [
  'list',
  'filter_person',
  'filter_type',
  'filter_type_es',
  'filter_type_fr',
  'filter_type_pt',
  'filter_event',
  'dates',
  'date_invalid',
  'filtered',
  'filtered_service',
  'empty_filter',
  'detail',
  'detail_gone',
  'detail_signin',
  'detail_old',
  'detail_system',
  'detail_guest_removed',
  'detail_guest_gone',
  'detail_skipped',
  'detail_section',
  'detail_dish',
  'detail_export',
  'detail_plan',
  'detail_override_ended',
  'detail_message',
  'detail_service',
  'detail_course',
  'list_assisted',
  'list_assisted_es',
  'list_assisted_fr',
  'list_assisted_pt',
  'detail_assisted',
  'detail_assisted_left',
  'detail_assisted_es',
  'list_credits',
  'list_credits_fr',
  'detail_credits_granted',
  'detail_credits_asked',
  'detail_credits_declined',
  'detail_credits_declined_fr',
  'detail_credits_withdrawn',
  'detail_credits_back',
  'detail_credits_back_approved',
  'detail_credits_one',
  'export',
  'export_small',
  'export_preparing',
  'export_too_many',
  'locked',
  'loading',
  'failed',
] as const;

const DETAILS: Record<string, string> = {
  detail: 'live',
  detail_gone: 'deleted',
  detail_signin: 'signIn',
  detail_old: 'domainAdded',
  detail_system: 'proved',
  detail_guest_removed: 'guestRemoved',
  detail_guest_gone: 'guestGone',
  detail_skipped: 'skipped',
  detail_section: 'floorLead',
  detail_dish: 'dish',
  detail_export: 'exported',
  detail_plan: 'planChanged',
  detail_override_ended: 'overrideEnded',
  detail_message: 'messageSent',
  detail_service: 'courseFired',
  detail_course: 'courseChanged',
  detail_assisted: 'created',
  detail_assisted_left: 'createdLeft',
  detail_credits_granted: 'granted',
  detail_credits_asked: 'grantAsked',
  detail_credits_declined: 'grantDeclined',
  detail_credits_withdrawn: 'grantWithdrawn',
  detail_credits_back: 'creditedBack',
  detail_credits_back_approved: 'creditBackApproved',
  detail_credits_one: 'grantedOne',
};

/** Oct 9 to Oct 15: support's grants and credit backs, and nothing else. */
const CREDIT_DAYS = { from: '2026-10-09', to: '2026-10-15' };

export function auditStart(state: string): AuditStart {
  const start: AuditStart = {
    load: 'loaded',
    locked: false,
    filters: NO_FILTERS,
    menu: null,
    dates: null,
    detail: null,
    exporting: null,
    preparing: false,
    told: null,
    lang: 'en',
    scrollTo: null,
  };

  switch (state) {
    case 'filter_person':
      return { ...start, menu: 'person' };
    case 'filter_type':
      return { ...start, menu: 'type' };
    case 'filter_type_es':
    case 'filter_type_fr':
    case 'filter_type_pt':
      return { ...start, menu: 'type', lang: state.slice(-2) as TypeLang };
    case 'list_assisted':
      return { ...start, scrollTo: 'created' };
    case 'list_assisted_es':
    case 'list_assisted_fr':
    case 'list_assisted_pt':
      return { ...start, scrollTo: 'created', lang: state.slice(-2) as TypeLang };
    case 'detail_assisted_es':
      return { ...start, detail: 'created', lang: 'es' };
    case 'list_credits':
      return { ...start, filters: { ...NO_FILTERS, ...CREDIT_DAYS } };
    case 'list_credits_fr':
      return { ...start, filters: { ...NO_FILTERS, ...CREDIT_DAYS }, lang: 'fr' };
    case 'detail_credits_declined_fr':
      return {
        ...start,
        detail: 'grantDeclined',
        filters: { ...NO_FILTERS, ...CREDIT_DAYS },
        lang: 'fr',
      };
    case 'filter_event':
      return { ...start, menu: 'event' };
    case 'dates':
      return {
        ...start,
        filters: { ...NO_FILTERS, from: '2026-10-01', to: '2026-10-19' },
        dates: { from: '2026-10-01', to: '2026-10-19' },
      };
    case 'date_invalid':
      return { ...start, dates: { from: '2026-10-19', to: '2026-10-01' } };
    case 'filtered':
      return { ...start, filters: { ...NO_FILTERS, type: 'Sign-in and security' } };
    case 'filtered_service':
      return { ...start, filters: { ...NO_FILTERS, type: 'Service' } };
    case 'empty_filter':
      return { ...start, filters: { ...NO_FILTERS, person: VIEWERS.ana.name, type: 'Events' } };
    case 'export':
      return { ...start, exporting: 'asking' };
    case 'export_small':
      return { ...start, told: downloading('CSV') };
    case 'export_too_many':
      return { ...start, exporting: 'tooMany' };
    case 'export_preparing':
      return { ...start, preparing: true };
    case 'locked':
      return { ...start, locked: true };
    case 'loading':
    case 'failed':
      return { ...start, load: state };
    default:
      return {
        ...start,
        detail: DETAILS[state] ?? null,
        ...(state.startsWith('detail_credits_')
          ? { filters: { ...NO_FILTERS, ...CREDIT_DAYS } }
          : {}),
      };
  }
}
