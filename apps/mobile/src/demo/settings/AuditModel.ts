import {
  type AuditEntry,
  type AuditType,
  AUDIT_EVENTS,
  AUDIT_PEOPLE,
  AUDIT_TYPES,
  ENTRIES,
  ALL_TYPES,
  TYPE_WORDS,
  type TypeLang,
  SUPPORT,
} from './AuditSample.ts';
import { balanceWords, creditRows, creditWhat, supportWords } from './AuditCredits.ts';
import { type DataSay, type DataZone, NOW, plusDays, ZONE } from './DataSample.ts';
import { AUDIT_WORDS as A } from './DataWords.ts';
import type { Load } from './RolesSample.ts';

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
export type AuditState = (typeof AUDIT_STATES)[number];

/** The phone has no Export: its states open the list there. */
const EXPORT_STATES: readonly AuditState[] = [
  'export',
  'export_small',
  'export_preparing',
  'export_too_many',
];

export function auditStateOf(name: string | undefined, phone: boolean): AuditState {
  const state = AUDIT_STATES.find((one) => one === name) ?? 'list';

  return phone && EXPORT_STATES.includes(state) ? 'list' : state;
}

export type Menu = 'person' | 'type' | 'event';
export type Format = 'csv' | 'jsonLines';
/** How many entries match, as Export answers: one download, prepared and emailed, or too many. */
export type Scale = 'small' | 'large' | 'tooMany';

export interface Range {
  from: string;
  to: string;
}

export interface Filters {
  person: string | null;
  type: AuditType | null;
  event: string | null;
  range: Range | null;
}

export const NO_FILTERS: Filters = { person: null, type: null, event: null, range: null };

export interface AuditStart {
  load: Load;
  locked: boolean;
  filters: Filters;
  menu: Menu | null;
  dates: Range | null;
  open: string | null;
  exporting: { format: Format; refused: boolean } | null;
  preparing: boolean;
  toast: string | null;
  scale: Scale;
  /** The language the types are named in; the rest of the demo is English. */
  lang: TypeLang;
}

export const SAMPLE_RANGE: Range = { from: '2026-10-01', to: '2026-10-19' };
/** Oct 9 to Oct 15: support's grants and credit backs, and nothing else. */
export const CREDIT_RANGE: Range = { from: '2026-10-09', to: '2026-10-15' };

export function auditStart(state: AuditState): AuditStart {
  const base: AuditStart = {
    load: 'loaded',
    locked: false,
    filters: NO_FILTERS,
    menu: null,
    dates: null,
    open: null,
    exporting: null,
    preparing: false,
    toast: null,
    scale: 'small',
    lang: 'en',
  };
  const detail = (id: string) => ({ ...base, open: id });
  const credits = (id: string) => ({
    ...detail(id),
    filters: { ...NO_FILTERS, range: CREDIT_RANGE },
  });

  switch (state) {
    case 'list':
      return base;
    case 'loading':
    case 'failed':
      return { ...base, load: state };
    case 'locked':
      return { ...base, locked: true };
    case 'filter_person':
      return { ...base, menu: 'person' };
    case 'filter_type':
      return { ...base, menu: 'type' };
    case 'filter_type_es':
      return { ...base, menu: 'type', lang: 'es' };
    case 'filter_type_fr':
      return { ...base, menu: 'type', lang: 'fr' };
    case 'filter_type_pt':
      return { ...base, menu: 'type', lang: 'pt' };
    case 'filter_event':
      return { ...base, menu: 'event' };
    case 'dates':
      return { ...base, dates: SAMPLE_RANGE };
    case 'date_invalid':
      return { ...base, dates: { from: SAMPLE_RANGE.to, to: SAMPLE_RANGE.from } };
    case 'filtered':
      return { ...base, filters: { ...NO_FILTERS, type: 'Sign-in and security' } };
    case 'filtered_service':
      return { ...base, filters: { ...NO_FILTERS, type: 'Service' } };
    case 'empty_filter':
      return { ...base, filters: { ...NO_FILTERS, person: 'Ana Souza', type: 'Events' } };
    case 'detail':
      return detail('live');
    case 'detail_gone':
      return detail('deleted');
    case 'detail_signin':
      return detail('rules');
    case 'detail_old':
      return detail('added');
    case 'detail_system':
      return detail('proved');
    case 'detail_guest_removed':
      return detail('guestRemoved');
    case 'detail_guest_gone':
      return detail('guestGone');
    case 'detail_skipped':
      return detail('skipped');
    case 'detail_section':
      return detail('floorLead');
    case 'detail_dish':
      return detail('dish');
    case 'detail_export':
      return detail('exported');
    case 'detail_plan':
      return detail('planChanged');
    case 'detail_override_ended':
      return detail('overrideEnded');
    case 'detail_message':
      return detail('messageSent');
    case 'detail_service':
      return detail('courseFired');
    case 'detail_course':
      return detail('courseChanged');
    case 'list_credits':
      return { ...base, filters: { ...NO_FILTERS, range: CREDIT_RANGE } };
    case 'list_credits_fr':
      return { ...base, filters: { ...NO_FILTERS, range: CREDIT_RANGE }, lang: 'fr' };
    case 'detail_credits_granted':
      return credits('granted');
    case 'detail_credits_asked':
      return credits('grantAsked');
    case 'detail_credits_declined':
      return credits('grantDeclined');
    case 'detail_credits_declined_fr':
      return { ...credits('grantDeclined'), lang: 'fr' };
    case 'detail_credits_withdrawn':
      return credits('grantWithdrawn');
    case 'detail_credits_back':
      return credits('creditedBack');
    case 'detail_credits_back_approved':
      return credits('creditBackApproved');
    case 'detail_credits_one':
      return credits('grantedOne');
    case 'export':
      return { ...base, exporting: { format: 'csv', refused: false } };
    case 'export_small':
      return { ...base, toast: A.downloading(A.csv) };
    case 'export_preparing':
      return { ...base, preparing: true, scale: 'large' };
    case 'export_too_many':
      return { ...base, exporting: { format: 'csv', refused: true }, scale: 'tooMany' };
  }
}

export function filtered(filters: Filters): boolean {
  return (
    filters.person != null || filters.type != null || filters.event != null || filters.range != null
  );
}

export function dayKeyIn(iso: string, zone: DataZone = ZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: zone,
  }).format(new Date(iso));
}

/** Kept for 365 days: the default range is the last 365 days to now. */
export function matching(
  filters: Filters,
  entries: readonly AuditEntry[] = ENTRIES,
  zone: DataZone = ZONE,
): AuditEntry[] {
  const oldest = plusDays(NOW, -365);

  return entries.filter((entry) => {
    const day = dayKeyIn(entry.at, zone);
    if (filters.range == null && entry.at < oldest) return false;
    if (filters.range != null && (day < filters.range.from || day > filters.range.to)) return false;
    if (filters.person != null && entry.who !== filters.person) return false;
    if (filters.type != null && entry.type !== filters.type) return false;

    return filters.event == null || entry.event === filters.event;
  });
}

export interface Day {
  key: string;
  heading: string;
  entries: AuditEntry[];
}

export function byDay(entries: readonly AuditEntry[], say: DataSay): Day[] {
  const today = say.dayKey(NOW);
  const days: Day[] = [];
  for (const entry of entries) {
    const key = say.dayKey(entry.at);
    const last = days[days.length - 1];
    if (last?.key === key) last.entries.push(entry);
    else {
      const day = say.day(entry.at);
      days.push({ key, heading: key === today ? A.today(day) : day, entries: [entry] });
    }
  }

  return days;
}

/** The row's and Entry's line: a credits entry's from what it recorded, in the reader's language; any other as the API wrote it. */
export function whatOf(entry: AuditEntry, lang: TypeLang = 'en'): string {
  return entry.credits == null ? entry.what : creditWhat(entry.credits, lang);
}

export function whoOf(entry: AuditEntry, lang: TypeLang = 'en'): string {
  return entry.who === SUPPORT ? supportWords(lang) : entry.who;
}

export function entryLine(entry: AuditEntry, lang: TypeLang = 'en'): string {
  return `${whoOf(entry, lang)} · ${TYPE_WORDS[lang][entry.type]}`;
}

export interface Choice {
  value: string | null;
  word: string;
}

export function menuChoices(menu: Menu, lang: TypeLang = 'en'): Choice[] {
  if (menu === 'person')
    return [
      { value: null, word: A.anyone },
      ...AUDIT_PEOPLE.map(({ name, left }) => ({ value: name, word: left ? A.left(name) : name })),
    ];
  if (menu === 'type')
    return [
      { value: null, word: ALL_TYPES[lang] },
      ...AUDIT_TYPES.map((type) => ({ value: type, word: TYPE_WORDS[lang][type] })),
    ];

  return [
    { value: null, word: A.allEvents },
    ...AUDIT_EVENTS.map((event) => ({ value: event, word: event })),
  ];
}

export function rangeWords(range: Range | null, locale: string): string {
  if (range == null) return A.lastYear;
  const format = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

  const day = (key: string) => format.format(new Date(`${key}T12:00:00Z`));

  return `${day(range.from)} to ${day(range.to)}`;
}

/** What each menu button reads: its resting words, or what is picked. */
export function buttonWords(
  filters: Filters,
  locale: string,
  lang: TypeLang = 'en',
): Record<Menu | 'dates', string> {
  return {
    person: filters.person ?? A.anyone,
    type: filters.type == null ? ALL_TYPES[lang] : TYPE_WORDS[lang][filters.type],
    event: filters.event ?? A.allEvents,
    dates: rangeWords(filters.range, locale),
  };
}

export const MENU_NAMES: Record<Menu | 'dates', string> = {
  person: A.person,
  type: A.type,
  event: A.event,
  dates: A.dates,
};

/** Caught at once, under To: the start after the end. */
export function datesProblem(range: Range): string | null {
  return range.from > range.to ? A.order : null;
}

export interface DetailRow {
  label: string;
  value: string;
  code?: string;
  /** Where what it was done to is seen, while it exists. */
  href?: string;
  codeOnly?: boolean;
}

export function detailRows(entry: AuditEntry, say: DataSay, lang: TypeLang = 'en'): DetailRow[] {
  const L = A.labels;
  const rows: (DetailRow | null)[] = [
    { label: L.when, value: say.exact(entry.at) },
    {
      label: L.who,
      value: entry.whoEmail == null ? whoOf(entry, lang) : `${entry.who} · ${entry.whoEmail}`,
    },
    { label: L.what, value: whatOf(entry, lang) },
    entry.on == null
      ? null
      : {
          label: L.on,
          value: entry.on.gone ? A.gone(entry.on.name) : entry.on.name,
          ...(entry.on.href == null || entry.on.gone ? {} : { href: entry.on.href }),
        },
    entry.credits != null
      ? { label: L.changes, value: balanceWords(entry.credits, lang) }
      : entry.changes == null
        ? null
        : {
            label: L.changes,
            value: typeof entry.changes === 'string' ? entry.changes : entry.changes.join('\n'),
          },
    ...(entry.credits == null ? (entry.recorded ?? []) : creditRows(entry.credits, lang)),
    { label: L.kind, value: `${TYPE_WORDS[lang][entry.type]} ·`, code: entry.action },
    entry.address == null
      ? null
      : { label: L.address, value: '', code: entry.address, codeOnly: true },
    entry.device == null ? null : { label: L.device, value: entry.device },
    { label: L.reference, value: '', code: entry.reference, codeOnly: true },
  ];

  return rows.filter((row): row is DetailRow => row != null);
}

export function entryOf(id: string | null): AuditEntry | null {
  return ENTRIES.find((entry) => entry.id === id) ?? null;
}

/** Export answers by how many match: up to 10,000 download, up to 1,000,000 are prepared, more are refused. */
export function exportAnswer(scale: Scale): 'download' | 'prepare' | 'refuse' {
  return scale === 'small' ? 'download' : scale === 'large' ? 'prepare' : 'refuse';
}

export const FORMAT_WORDS: Record<Format, string> = { csv: A.csv, jsonLines: A.jsonLines };
