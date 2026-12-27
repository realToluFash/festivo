import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { type CreditRecord, balanceWords, creditRows, creditWhat } from './AuditCredits.ts';

/** sc-611's six with sc-71986's six and sc-114856's two between them, in the AC's order. */
export const AUDIT_TYPES = [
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
export type AuditType = (typeof AUDIT_TYPES)[number];

export const TYPE_LANGS = ['en', 'es', 'fr', 'pt'] as const;
export type TypeLang = (typeof TYPE_LANGS)[number];

const SECTIONS = {
  Guests: 'guests',
  Menu: 'menu',
  Seating: 'seating',
  Messages: 'messages',
  Schedule: 'schedule',
  Staff: 'staff',
  Budget: 'budget',
} as const satisfies Partial<Record<AuditType, keyof typeof en.eventNav>>;

const sectionWords = (nav: Record<(typeof SECTIONS)[keyof typeof SECTIONS], string>) =>
  Object.fromEntries(Object.entries(SECTIONS).map(([type, key]) => [type, nav[key]])) as Record<
    keyof typeof SECTIONS,
    string
  >;

/** The menu's first row, as the product's own auditLog.allTypes reads it. */
export const ALL_TYPES: Record<TypeLang, string> = {
  en: en.auditLog.allTypes,
  es: es.auditLog.allTypes,
  fr: fr.auditLog.allTypes,
  pt: pt.auditLog.allTypes,
};

/** The event's sections' own words (eventNav), and Service's as the web's sidebar reads it; sc-611's six outside English are proposals for the linguist. */
export const TYPE_WORDS: Record<TypeLang, Record<AuditType, string>> = {
  en: Object.fromEntries(AUDIT_TYPES.map((type) => [type, type])) as Record<AuditType, string>,
  es: {
    Events: 'Eventos',
    'Event access': 'Acceso a eventos',
    ...sectionWords(es.eventNav),
    Service: 'Servicio',
    'Members and invitations': 'Miembros e invitaciones',
    'Sign-in and security': 'Inicio de sesión y seguridad',
    Organisation: 'Organización',
    'Audit log': 'Registro de auditoría',
  },
  fr: {
    Events: 'Événements',
    'Event access': 'Accès aux événements',
    ...sectionWords(fr.eventNav),
    Service: 'Service',
    'Members and invitations': 'Membres et invitations',
    'Sign-in and security': 'Connexion et sécurité',
    Organisation: 'Organisation',
    'Audit log': 'Journal d’audit',
  },
  pt: {
    Events: 'Eventos',
    'Event access': 'Acesso a eventos',
    ...sectionWords(pt.eventNav),
    Service: 'Serviço',
    'Members and invitations': 'Membros e convites',
    'Sign-in and security': 'Início de sessão e segurança',
    Organisation: 'Organização',
    'Audit log': 'Registo de auditoria',
  },
};

export interface AuditEntry {
  id: string;
  at: string;
  what: string;
  who: string;
  /** The person's address now; none for System. */
  whoEmail: string | null;
  type: AuditType;
  action: string;
  /** What inside the organisation it was done to; `href` is where it is seen while it exists. None for the organisation itself, as the API gives none (sc-121073). */
  on: { name: string; href: string | null; gone: boolean } | null;
  /** The event it is on, for the Event filter. */
  event: string | null;
  /** One line per field the edit changed, in the product's order (sc-170306: Name, Served at, Choose by). */
  changes: string | readonly string[] | null;
  /** What an entry recorded beside any change, each a row of its own: an export's format, filters and count, or a plan change's reason. */
  recorded?: readonly { label: string; value: string }[];
  address: string | null;
  device: string | null;
  reference: string;
  /** Support's grants and credit backs (sc-169428): the line, the balance and the reasons are read from what the entry recorded, in the reader's language. */
  credits?: CreditRecord;
}

const FOLAKE = { who: 'Folake Adeyemi', whoEmail: 'folake@ire.events' };
const JULIEN = { who: 'Julien Moreau', whoEmail: 'julien@ire.events' };
const PRIYA = { who: 'Priya Shah', whoEmail: 'priya@ire.events' };
const quiet = { event: null, changes: null, address: null, device: null };

export const SUPPORT = 'Soirely support';
const OUTAGE = 'Goodwill after the outage on Oct 13, ticket 4248';
const TWICE = 'Pack bought twice, ticket 4252';
const SMS_OUTAGE = 'SMS outage on Oct 14, ticket 4256';

const credit = (id: string, at: string, record: CreditRecord, reference: string): AuditEntry => ({
  ...quiet,
  id,
  at,
  what: creditWhat(record),
  who: SUPPORT,
  whoEmail: null,
  type: 'Organisation',
  action: `organisation.credits_${record.action}`,
  on: null,
  reference,
  changes: balanceWords(record),
  recorded: creditRows(record),
  credits: record,
});

export const WEDDING = 'Adaeze & Tunde’s wedding';
export const IRETI = 'Ireti at 40';
export const TOLA = 'Tola & Seun’s wedding';
export const BISI = 'Bisi & Kola’s engagement';
const WEDDING_ID = 'evt-wed-4';
/** As eventHref writes them, kept here so the sample needs nothing from the events demo. */
const eventHref = (id: string, query: { area?: string; state?: string } = {}) => {
  const search = Object.entries(query)
    .map(([key, value]) => `${key}=${value}`)
    .join('&');

  return search === '' ? `/demo/events/${id}` : `/demo/events/${id}?${search}`;
};
/** The floor lead's Service, where service is started and each course fired (sc-4009). */
const SERVICE_HREF = '/demo/service-fire?state=started';
const section = (type: AuditType, area: string) => ({
  name: `${WEDDING} · ${type}`,
  href: eventHref(WEDDING_ID, { area }),
  gone: false,
});

/** Newest first, the instants in UTC: London is an hour ahead until Oct 25, on BST. */
export const ENTRIES: readonly AuditEntry[] = [
  {
    ...quiet,
    ...FOLAKE,
    id: 'exported',
    at: '2026-10-19T10:42:09Z',
    what: 'Exported the audit log',
    type: 'Audit log',
    action: 'audit_log.exported',
    on: null,
    reference: '7c3e9a14-2b6d-4f81-9e05-d8a1f62b3c47',
    recorded: [
      { label: 'Format', value: 'CSV' },
      { label: 'Filters', value: 'Person: Priya Shah · Type: Event access' },
      { label: 'Entries', value: '3' },
    ],
  },
  {
    ...quiet,
    ...FOLAKE,
    id: 'downloaded',
    at: '2026-10-19T09:05:18Z',
    what: 'Downloaded Ire Events’s data',
    type: 'Organisation',
    action: 'data_export.downloaded',
    on: null,
    reference: '5e2b7c90-1d4a-4f6e-8b3c-2a9d7e1f4c58',
  },
  {
    ...quiet,
    ...FOLAKE,
    id: 'asked',
    at: '2026-10-19T08:30:02Z',
    what: 'Asked for an export of Ire Events’s data',
    type: 'Organisation',
    action: 'data_export.requested',
    on: null,
    reference: '9a4f1e27-6c3b-4d8a-b5e2-7f0c3d9a1b64',
  },
  {
    ...quiet,
    ...PRIYA,
    id: 'access',
    at: '2026-10-19T07:15:41Z',
    what: `Added Tom Becker to ${WEDDING} as Can check guests in`,
    type: 'Event access',
    action: 'event_access.granted',
    on: { name: WEDDING, href: eventHref(WEDDING_ID), gone: false },
    event: WEDDING,
    reference: 'd7c3a815-2e9f-4b6d-a1c4-8e5b2f7d0a93',
  },
  {
    ...quiet,
    ...PRIYA,
    id: 'courseFired',
    at: '2026-10-18T19:05:44Z',
    what: 'Fired a course',
    type: 'Service',
    action: 'service.fired',
    on: { name: `${WEDDING} · Service`, href: SERVICE_HREF, gone: false },
    event: WEDDING,
    reference: '4b7e2a91-0c5d-4f38-9a16-e3d8b5c7f204',
  },
  {
    ...quiet,
    ...PRIYA,
    id: 'skipped',
    at: '2026-10-18T18:42:09Z',
    what: 'Skipped Toasts during the event',
    type: 'Schedule',
    action: 'run_of_show.item_skipped',
    on: section('Schedule', 'schedule'),
    event: WEDDING,
    reference: '8c2e5f17-4a9b-4d36-b0e8-1f7a3c6d92e5',
  },
  {
    ...quiet,
    ...JULIEN,
    id: 'messageSent',
    at: '2026-10-18T16:30:18Z',
    what: 'Sent a message to the guests',
    type: 'Messages',
    action: 'guest_message.sent',
    on: section('Messages', 'messages'),
    event: WEDDING,
    reference: 'e2a9c4f7-6b13-4d85-8f0a-1c7d3b5e9a62',
  },
  {
    ...quiet,
    ...PRIYA,
    id: 'floorLead',
    at: '2026-10-18T15:10:31Z',
    what: 'Chose the floor lead',
    type: 'Staff',
    action: 'stations.floor_lead_set',
    on: section('Staff', 'staff'),
    event: WEDDING,
    reference: '3f9d1b6e-7c24-4a85-9e0b-5d8c2a7f1e43',
  },
  {
    ...quiet,
    ...JULIEN,
    id: 'budgetLine',
    at: '2026-10-18T13:25:12Z',
    what: 'Added Lighting to the budget',
    type: 'Budget',
    action: 'budget_line.added',
    on: section('Budget', 'budget'),
    event: WEDDING,
    reference: 'b7a40e2c-1d68-4f93-a5c1-8e2f6b9d0a74',
  },
  {
    ...quiet,
    ...FOLAKE,
    id: 'seatMoved',
    at: '2026-10-18T11:03:47Z',
    what: 'Moved Dr Emeka Nwosu to Table 4',
    type: 'Seating',
    action: 'seating.guest_moved',
    on: {
      name: 'Dr Emeka Nwosu',
      href: eventHref(WEDDING_ID, { area: 'guests', state: 'guest' }),
      gone: false,
    },
    event: WEDDING,
    changes: 'Table: Table 2 → Table 4',
    reference: '0e6b9c3a-5f12-4d7e-8a49-c3d1f7b2e586',
  },
  {
    ...quiet,
    ...JULIEN,
    id: 'guestRemoved',
    at: '2026-10-18T10:20:05Z',
    what: 'Removed a guest',
    type: 'Guests',
    action: 'guest.removed',
    on: section('Guests', 'guests'),
    event: WEDDING,
    reference: '6d3a8f05-2b71-4e9c-b4d6-7a0e1c5f3b28',
  },
  {
    ...quiet,
    ...JULIEN,
    id: 'courseChanged',
    at: '2026-10-18T09:15:36Z',
    what: 'Changed the course Starter',
    type: 'Menu',
    action: 'menu.course_changed',
    on: section('Menu', 'menu'),
    event: WEDDING,
    changes: ['Served at: 19:30 → 20:30', 'Choose by: Mar 15, 2027 → Mar 14, 2027'],
    reference: '2a6f9c14-7e3b-4d58-b0a2-c9e1d4f7b386',
  },
  {
    ...quiet,
    ...JULIEN,
    id: 'guestGone',
    at: '2026-10-18T08:48:55Z',
    what: 'Changed a guest’s needs',
    type: 'Guests',
    action: 'guest.needs_changed',
    on: { name: 'A guest', href: null, gone: true },
    event: WEDDING,
    reference: 'f1c7e4a9-8d35-4b02-9f6e-2a5b8d1c7e30',
  },
  {
    ...quiet,
    ...FOLAKE,
    id: 'dish',
    at: '2026-10-18T07:30:22Z',
    what: 'Added Jollof rice to Ire Events’s dishes',
    type: 'Menu',
    action: 'dish.added',
    on: { name: 'Jollof rice', href: null, gone: false },
    reference: '9b5f2d8e-6a13-4c7f-a0d4-e8c3b1f6a952',
  },
  {
    ...quiet,
    ...FOLAKE,
    id: 'retention',
    at: '2026-10-17T13:20:09Z',
    what: 'Turned on deleting guest data 90 days after an event',
    type: 'Organisation',
    action: 'retention.turned_on',
    on: null,
    reference: '3b8e6d24-7f1a-4c9e-9d2b-5a4c1e8f7b06',
  },
  {
    ...quiet,
    ...FOLAKE,
    id: 'live',
    at: '2026-10-17T08:12:44Z',
    what: `Made ${IRETI} live`,
    type: 'Events',
    action: 'event.made_live',
    on: { name: IRETI, href: eventHref('evt-ireti-2'), gone: false },
    event: IRETI,
    changes: 'Live: Off → On',
    reference: 'c41e9a7b-2f6d-4b1e-9a53-7d0e6c2b8f14',
  },
  {
    ...quiet,
    ...JULIEN,
    id: 'invited',
    at: '2026-10-16T17:05:27Z',
    what: 'Invited nnamdi.eze@ire.events as Member',
    type: 'Members and invitations',
    action: 'invitation.sent',
    on: null,
    reference: '6f1d9b3e-8a2c-4e7f-b0d5-3c6a9e2f1d87',
  },
  {
    ...quiet,
    ...FOLAKE,
    id: 'rules',
    at: '2026-10-16T15:48:13Z',
    what: 'Changed the sign-in rules: everyone needs two-factor',
    type: 'Sign-in and security',
    action: 'sign_in_rules.changed',
    on: null,
    changes: 'Everyone needs two-factor: Off → On',
    address: '203.0.113.17',
    device: 'Safari on macOS',
    reference: 'a2e7f4c1-5b9d-4a3e-8c6f-1d0b7e4a9c25',
  },
  {
    ...quiet,
    ...JULIEN,
    id: 'added',
    at: '2026-10-16T15:45:06Z',
    what: 'Added ireevents.com to Email domains',
    type: 'Sign-in and security',
    action: 'email_domain.added',
    on: null,
    address: '203.0.113.17',
    reference: 'e8b1c6d3-4f2a-4b7e-a9d0-6c5e3f1b8a72',
  },
  {
    ...quiet,
    ...JULIEN,
    id: 'held',
    at: '2026-10-16T10:05:52Z',
    what: `Held back ${TOLA} from deleting guest data`,
    type: 'Organisation',
    action: 'retention.event_held',
    on: { name: TOLA, href: null, gone: false },
    event: TOLA,
    reference: '1c9f5a8e-3d7b-4e2c-b6a1-9f4d2e7c0b38',
  },
  {
    ...quiet,
    id: 'planChanged',
    at: '2026-10-16T08:20:14Z',
    what: 'Changed the plan of Ire Events',
    who: 'Soirely support',
    whoEmail: null,
    type: 'Organisation',
    action: 'organisation.plan_changed',
    on: null,
    reference: '3b8e1f6a-0c4d-4a92-b7e5-6d2f9a1c8e07',
    changes: 'Plan: Free → Enterprise',
    recorded: [{ label: 'Reason', value: 'QA retest' }],
  },
  {
    ...quiet,
    id: 'overrideEnded',
    at: '2026-10-15T23:59:00Z',
    what: 'An override for Ire Events ended',
    who: 'System',
    whoEmail: null,
    type: 'Organisation',
    action: 'organisation.override_lapsed',
    on: null,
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
    ...quiet,
    id: 'proved',
    at: '2026-10-06T10:02:00Z',
    what: 'Proved ire.events',
    who: 'System',
    whoEmail: null,
    type: 'Sign-in and security',
    action: 'email_domain.proved',
    on: null,
    reference: '7d4a2e9c-6b1f-4c8d-a3e5-0f9b8c2d6e41',
  },
  {
    ...quiet,
    ...JULIEN,
    id: 'deleted',
    at: '2026-10-06T09:40:35Z',
    what: `Deleted ${BISI}`,
    type: 'Events',
    action: 'event.deleted',
    on: { name: BISI, href: null, gone: true },
    event: BISI,
    reference: 'b5f0e3a7-9c2d-4f6b-8e1a-4d7c9b3f2e60',
  },
];

/** The Person menu: Anyone, then the members, then anybody gone, marked as left. */
export const AUDIT_PEOPLE: readonly { name: string; left: boolean }[] = [
  { name: 'Folake Adeyemi', left: false },
  { name: 'Julien Moreau', left: false },
  { name: 'Priya Shah', left: false },
  { name: 'Ana Souza', left: false },
  { name: 'Tom Becker', left: false },
  { name: 'Marta Silva', left: true },
];

export const AUDIT_EVENTS: readonly string[] = [WEDDING, BISI, IRETI, TOLA];
