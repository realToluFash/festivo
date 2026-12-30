import {
  EVENT_NAME_MAXIMUM,
  EVENT_TYPES,
  HOST_NAME_MAXIMUM,
  VENUE_NAME_MAXIMUM,
  visibleLength,
} from '@soirely/domain';

import { ZONES } from '../events/EventsSample.ts';
import type { Moment as Wall, NewTyped } from '../events/NewEventModel.ts';
import { NOW, PEOPLE, changedWords } from './EnquiriesModel.ts';
import { cutVisible, type FormState } from './EnquiryToEventModel.ts';

/** The only fields the assistant may propose, in New event's order (sc-31233). */
export const ASSIST_FIELDS = [
  'name',
  'type',
  'host',
  'start',
  'end',
  'venueName',
  'timeZone',
] as const;
export type AssistField = (typeof ASSIST_FIELDS)[number];

export interface Values {
  name: string;
  type: string;
  host: string;
  start: Wall;
  end: Wall;
  venueName: string;
  timeZone: string;
}

export interface DraftNote {
  id: string;
  author: string;
  at: string;
  text: string;
}

export interface Raw {
  field: AssistField;
  value: string | Wall;
  quote: string | null;
  noteId: string | null;
}

export interface Answer {
  proposals: readonly Raw[];
  settle: readonly string[];
}

export type Source = { noteId: string; at: string; quote: string } | 'enquiry';

export interface Proposal {
  field: AssistField;
  value: string | Wall;
  source: Source;
}

export const NOTES_CAP = 24_000;
export const QUOTE_MAXIMUM = 200;

export interface Sent {
  sent: readonly DraftNote[];
  unread: number;
}

/** Newest first, whole notes, stopping at the first that would pass the cap: no older note is sent after it, even a short one. */
export function notesSent(notes: readonly DraftNote[], cap: number = NOTES_CAP): Sent {
  let total = 0;
  let count = 0;
  for (const note of notes) {
    total += visibleLength(note.text);
    if (total > cap) break;
    count += 1;
  }

  return { sent: notes.slice(0, count), unread: notes.length - count };
}

const PHONE = /\+?\d[\d ().-]{6,}\d/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

/** What leaves Soirely for a note: its phone numbers and email addresses replaced. */
export function stripped(text: string): string {
  return text.replace(EMAIL, '[email]').replace(PHONE, '[phone]');
}

const spaced = (text: string) => text.replace(/\s+/g, ' ').trim();

export function quoteFound(quote: string, text: string): boolean {
  return spaced(quote) !== '' && spaced(stripped(text)).includes(spaced(quote));
}

const MAXIMUM: Partial<Record<AssistField, number>> = {
  name: EVENT_NAME_MAXIMUM,
  venueName: VENUE_NAME_MAXIMUM,
  host: HOST_NAME_MAXIMUM,
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function realDay(date: string): boolean {
  if (!DATE.test(date)) return false;
  const day = new Date(`${date}T00:00:00Z`);

  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(date);
}

function wallOk(wall: Wall): boolean {
  return realDay(wall.date) && (wall.time === '' || TIME.test(wall.time));
}

function backward(start: Wall, end: Wall): boolean {
  if (start.date === '' || end.date === '') return false;
  if (end.date !== start.date) return end.date < start.date;

  return start.time !== '' && end.time !== '' && end.time < start.time;
}

function same(one: string | Wall, other: string | Wall): boolean {
  return typeof one === 'string' || typeof other === 'string'
    ? one === other
    : one.date === other.date && one.time === other.time;
}

/** The answer as Soirely keeps it: off-list types and zones, refused dates, quotes no sent note holds, and values the field already has are dropped; long text is cut at a whole grapheme cluster. */
export function proposalsFrom(answer: Answer, sent: readonly DraftNote[], now: Values): Proposal[] {
  const kept: Proposal[] = [];
  for (const raw of answer.proposals) {
    if (!ASSIST_FIELDS.includes(raw.field)) continue;
    let value = raw.value;
    if (raw.field === 'type' && !(EVENT_TYPES as readonly string[]).includes(String(value)))
      continue;
    if (raw.field === 'timeZone' && !(ZONES as readonly string[]).includes(String(value))) continue;
    if (raw.field === 'start' || raw.field === 'end') {
      if (typeof value === 'string' || !wallOk(value)) continue;
    } else if (typeof value !== 'string') continue;
    const most = MAXIMUM[raw.field];
    if (most != null && typeof value === 'string') value = cutVisible(value, most);
    let source: Source = 'enquiry';
    if (raw.noteId != null || raw.quote != null) {
      const note = sent.find((one) => one.id === raw.noteId);
      if (note == null || raw.quote == null) continue;
      if (visibleLength(raw.quote) > QUOTE_MAXIMUM || !quoteFound(raw.quote, note.text)) continue;
      source = { noteId: note.id, at: note.at, quote: spaced(raw.quote) };
    }
    if (same(value, now[raw.field])) continue;
    kept.push({ field: raw.field, value, source });
  }

  return withoutBackwardEnd(kept, now);
}

function withoutBackwardEnd(kept: Proposal[], now: Values): Proposal[] {
  const start = (kept.find((one) => one.field === 'start')?.value ?? now.start) as Wall;
  const end = kept.find((one) => one.field === 'end')?.value as Wall | undefined;
  const ends = end ?? now.end;
  if (!backward(start, ends)) return kept;

  return kept.filter((one) => one.field !== (end == null ? 'start' : 'end'));
}

/** sc-3989's numbers for a draft: the included drafts left of this month's `total`, then credits. A `total` of null is a plan whose included drafts have no cap. */
export interface Allowance {
  total: number | null;
  included: number;
  credits: number;
}

export const DRAFT_CREDITS = 13;

export const ALLOWANCE = {
  included: { total: 100, included: 12, credits: 240 },
  credits: { total: 100, included: 0, credits: 240 },
  uncapped: { total: null, included: 0, credits: 240 },
} as const satisfies Record<string, Allowance>;

/** The line under Draft with the assistant, before it is pressed: none on a plan with no cap. */
export function costLine(allowance: Allowance, locale: string): string | null {
  if (allowance.total == null) return null;
  const count = (n: number) => n.toLocaleString(locale);
  if (allowance.included > 0)
    return AD.includedLeft(
      count(allowance.included),
      count(allowance.total),
      allowance.total === 1,
    );

  return AD.costs(DRAFT_CREDITS, count(allowance.credits), allowance.credits === 1);
}

/** A delivered draft is charged: an included draft while any are left, then its credits. */
export function charged(allowance: Allowance): Allowance {
  if (allowance.total == null) return allowance;
  if (allowance.included > 0) return { ...allowance, included: allowance.included - 1 };

  return { ...allowance, credits: Math.max(0, allowance.credits - DRAFT_CREDITS) };
}

/** No included draft and too few credits for one: Draft with the assistant is not shown. */
export function spent(allowance: Allowance): boolean {
  return allowance.total != null && allowance.included === 0 && allowance.credits < DRAFT_CREDITS;
}

export type Mark = 'proposed' | 'accepted' | 'dismissed' | 'edited';
export type Phase = 'ready' | 'drafting' | 'drafted' | 'failed' | 'off';

export interface Assist {
  phase: Phase;
  drafts: number;
  allowance: Allowance;
  before: Values;
  marks: Partial<Record<AssistField, Mark>>;
  proposals: Partial<Record<AssistField, Proposal>>;
  changing: readonly AssistField[];
  unread: number;
  settle: readonly string[];
  said: string | null;
}

export function assistFor(before: Values, allowance: Allowance = ALLOWANCE.included): Assist {
  return {
    phase: 'ready',
    drafts: 0,
    allowance,
    before,
    marks: {},
    proposals: {},
    changing: [],
    unread: 0,
    settle: [],
    said: null,
  };
}

export function drafting(assist: Assist, client: string): Assist {
  return { ...assist, phase: 'drafting', changing: [], said: AD.drafting(client) };
}

/** Draft again changes only fields still proposed, dismissed, or untouched: what the person accepted or edited stays theirs. */
export function delivered(
  assist: Assist,
  now: Values,
  answer: Answer,
  notes: readonly DraftNote[],
): { assist: Assist; values: Values } {
  const { sent, unread } = notesSent(notes);
  const open = (field: AssistField) =>
    assist.marks[field] !== 'accepted' &&
    assist.marks[field] !== 'edited' &&
    !assist.changing.includes(field);
  const reset: Partial<Values> = {};
  const marks: Partial<Record<AssistField, Mark>> = { ...assist.marks };
  for (const field of ASSIST_FIELDS) {
    if (marks[field] === 'proposed' && open(field)) {
      Object.assign(reset, { [field]: assist.before[field] });
      delete marks[field];
    }
  }
  const base = { ...now, ...reset };
  const proposals = proposalsFrom(answer, sent, base).filter((one) => open(one.field));
  const values = { ...base };
  const shown: Partial<Record<AssistField, Proposal>> = {};
  for (const one of proposals) {
    Object.assign(values, { [one.field]: one.value });
    marks[one.field] = 'proposed';
    shown[one.field] = one;
  }

  return {
    values,
    assist: {
      ...assist,
      phase: 'drafted',
      drafts: assist.drafts + 1,
      allowance: charged(assist.allowance),
      marks,
      proposals: shown,
      changing: [],
      unread,
      settle: answer.settle,
      said: proposals.length === 0 ? AD.nothing : AD.fieldsProposed(proposals.length),
    },
  };
}

export function failed(assist: Assist, gone: boolean): Assist {
  return { ...assist, phase: gone ? 'off' : 'failed', changing: [], said: AD.failed };
}

export function accepted(assist: Assist, field: AssistField): Assist {
  return { ...assist, marks: { ...assist.marks, [field]: 'accepted' } };
}

export function dismissed(
  assist: Assist,
  field: AssistField,
): { assist: Assist; value: Values[AssistField] } {
  return {
    assist: { ...assist, marks: { ...assist.marks, [field]: 'dismissed' } },
    value: assist.before[field],
  };
}

/** Any change the person makes: it ends a field's proposal, and while the draft is out it keeps the person's value. */
export function edited(assist: Assist, field: AssistField): Assist {
  return {
    ...assist,
    marks: { ...assist.marks, [field]: 'edited' },
    changing:
      assist.phase === 'drafting' && !assist.changing.includes(field)
        ? [...assist.changing, field]
        : assist.changing,
  };
}

export function movedFields(before: Values, after: Values): AssistField[] {
  return ASSIST_FIELDS.filter((field) => !same(before[field], after[field]));
}

export function stillProposed(assist: Assist): AssistField[] {
  return ASSIST_FIELDS.filter((field) => assist.marks[field] === 'proposed');
}

export function proposalOf(assist: Assist, field: AssistField): Proposal | null {
  return assist.marks[field] === 'proposed' ? (assist.proposals[field] ?? null) : null;
}

export function noteDate(at: string, locale: string): string {
  const said = changedWords(at, NOW, locale);

  return said.charAt(0).toLocaleLowerCase(locale) + said.slice(1);
}

export function sourceLine(source: Source, locale: string): string {
  return source === 'enquiry'
    ? AD.fromEnquiry
    : AD.fromNote(noteDate(source.at, locale), source.quote);
}

export const AD = {
  draft: 'Draft with the assistant',
  includedLeft: (n: string, total: string, one: boolean) =>
    `${n} of ${total} included ${one ? 'draft' : 'drafts'} left this month`,
  costs: (credits: number, left: string, one: boolean) =>
    `A draft costs ${credits} ${credits === 1 ? 'credit' : 'credits'} · ${left} ${one ? 'credit' : 'credits'} left`,
  again: 'Draft again',
  drafting: (client: string) => `Drafting from ${client}’s enquiry…`,
  proposed: 'Proposed',
  proposedFor: (field: string, source: string) => `Proposed for ${field}. ${source}`,
  accept: 'Accept',
  dismiss: 'Dismiss',
  fromNote: (date: string, quote: string) => `From the note written ${date}: “${quote}”`,
  fromEnquiry: 'From the enquiry',
  fieldsProposed: (n: number) => (n === 1 ? '1 field proposed.' : `${n} fields proposed.`),
  notesRead: (read: number, unread: number) =>
    `${read === 1 ? 'The assistant read the newest note.' : `The assistant read the ${read} newest notes.`} ${
      unread === 1 ? '1 older note wasn’t read.' : `${unread} older notes weren’t read.`
    }`,
  settle: 'Still to settle',
  nothing: 'The assistant found nothing to change.',
  failed: 'The assistant couldn’t draft this. The form has what the enquiry says.',
  askTitle: (n: number) =>
    n === 1 ? '1 field is still a proposal.' : `${n} fields are still proposals.`,
  askLine: (n: number) => (n === 1 ? 'Create the event with it?' : 'Create the event with them?'),
  createEvent: 'Create event',
  check: (n: number) => (n === 1 ? 'Check it' : 'Check them'),
  demoTitle: 'Demo only: what the draft meets',
  demoDeliver: 'Deliver the draft',
  demoFail: 'Fail it, or take over 30 seconds',
  demoOff: 'Switch the assistant off meanwhile',
} as const;

const WEEK_NOTE =
  'Pasted from Ada’s email: We would love the ceremony outdoors if the weather allows, with a covered space ready in case it rains. My mother has asked for a short prayer before the vows, and my father would like to say a few words at dinner. ';
const BRIEF_NOTE =
  'Planning brief, as we agreed on the call: welcome drinks on the lawn, a seated dinner for the families, speeches after the main course, then the band until late. The couple want a quiet table for the grandparents near the doors. ';
const FIRST_NOTE =
  'Pasted from the first email: Hello, we are planning our wedding for next summer and found you on Instagram. We are hoping for a garden and around a hundred guests from Lagos and London. ';

/** A pasted email: the same paragraph until it is at least this long, so the sample can pass the cap honestly. */
function pasted(paragraph: string, atLeast: number): string {
  return paragraph.repeat(Math.ceil(atLeast / visibleLength(paragraph))).trimEnd();
}

const note = (id: string, author: string, at: string, text: string): DraftNote => ({
  id,
  author,
  at,
  text,
});

/** Ada Okafor's notes, newest first: the latest moves the wedding from the 12th to the 19th. The three pasted ones take the total past 24,000, so the oldest two are not sent. */
export const ADA_NOTES: readonly DraftNote[] = [
  note(
    'a7',
    PEOPLE.kemi.name,
    '2026-11-17T08:20:00Z',
    'Ada rang: they’ve moved it to the 19th, same venue. Ceremony at 14:00 in the garden, then dinner and dancing.',
  ),
  note(
    'a6',
    PEOPLE.folake.name,
    '2026-11-12T10:30:00Z',
    'Her parents, Chief and Mrs Okafor, are hosting, and the invitations will say Ada & Obinna’s wedding.',
  ),
  note(
    'a5',
    PEOPLE.folake.name,
    '2026-11-09T14:00:00Z',
    'Venue confirmed: The Walled Garden at Hampton Court, not the main hall. They want to see it in January.',
  ),
  note('a4', PEOPLE.kemi.name, '2026-11-04T09:15:00Z', pasted(WEEK_NOTE, 9_600)),
  note('a3', PEOPLE.kemi.name, '2026-10-28T17:45:00Z', pasted(BRIEF_NOTE, 9_800)),
  note('a2', PEOPLE.folake.name, '2026-10-20T12:00:00Z', pasted(FIRST_NOTE, 5_200)),
  note('a1', PEOPLE.folake.name, '2026-10-14T08:30:00Z', 'First call. Wedding next June.'),
];

export const ADA_ANSWER: Answer = {
  proposals: [
    {
      field: 'name',
      value: 'Ada & Obinna’s wedding',
      noteId: 'a6',
      quote: 'the invitations will say Ada & Obinna’s wedding',
    },
    { field: 'type', value: 'wedding', noteId: null, quote: null },
    {
      field: 'host',
      value: 'Chief and Mrs Okafor',
      noteId: 'a6',
      quote: 'Her parents, Chief and Mrs Okafor, are hosting',
    },
    {
      field: 'start',
      value: { date: '2027-06-19', time: '14:00' },
      noteId: 'a7',
      quote: 'they’ve moved it to the 19th, same venue. Ceremony at 14:00 in the garden',
    },
    {
      field: 'end',
      value: { date: '2027-06-19', time: '' },
      noteId: 'a7',
      quote: 'they’ve moved it to the 19th',
    },
    {
      field: 'venueName',
      value: 'The Walled Garden, Hampton Court',
      noteId: 'a5',
      quote: 'Venue confirmed: The Walled Garden at Hampton Court, not the main hall.',
    },
    { field: 'timeZone', value: 'Europe/London', noteId: null, quote: null },
  ],
  settle: ['when the dinner ends', 'the venue’s address'],
};

export const BISI_NOTES: readonly DraftNote[] = [
  note(
    'b2',
    PEOPLE.tunde.name,
    '2026-11-16T15:00:00Z',
    'Same day as their wedding, the 14th. Small, family first, then friends.',
  ),
  note('b1', PEOPLE.tunde.name, '2026-11-11T11:20:00Z', 'Asked whether we can find a band.'),
];

export const BISI_ANSWER: Answer = {
  proposals: [
    {
      field: 'start',
      value: { date: '2027-02-14', time: '' },
      noteId: 'b2',
      quote: 'Same day as their wedding, the 14th.',
    },
  ],
  settle: ['the start time', 'the venue’s address'],
};

export const LUCIA_ANSWER: Answer = {
  proposals: [{ field: 'timeZone', value: 'Europe/Madrid', noteId: null, quote: null }],
  settle: ['the start time', 'the venue'],
};

export const ASSIST_STATES = [
  'ready',
  'ready-credits',
  'ready-uncapped',
  'drafting',
  'proposed',
  'accepted-dismissed',
  'no-notes',
  'nothing',
  'failed',
  'failed-off',
  'confirm',
] as const;
export type AssistState = (typeof ASSIST_STATES)[number];

export type AssistSource = 'ada' | 'bisi' | 'lucia';

export const ASSIST_SOURCE: Record<AssistState, AssistSource> = {
  ready: 'ada',
  'ready-credits': 'ada',
  'ready-uncapped': 'ada',
  drafting: 'ada',
  proposed: 'ada',
  'accepted-dismissed': 'ada',
  'no-notes': 'lucia',
  nothing: 'bisi',
  failed: 'ada',
  'failed-off': 'ada',
  confirm: 'ada',
};

export const ASSIST_SAMPLE: Record<AssistSource, { notes: readonly DraftNote[]; answer: Answer }> =
  {
    ada: { notes: ADA_NOTES, answer: ADA_ANSWER },
    bisi: { notes: BISI_NOTES, answer: BISI_ANSWER },
    lucia: { notes: [], answer: LUCIA_ANSWER },
  };

export interface Opening {
  assist: Assist;
  values: Values;
  asking: boolean;
}

export function openingOf(state: AssistState, before: Values, client: string): Opening {
  const sample = ASSIST_SAMPLE[ASSIST_SOURCE[state]];
  const fresh = assistFor(
    before,
    state === 'ready-credits'
      ? ALLOWANCE.credits
      : state === 'ready-uncapped'
        ? ALLOWANCE.uncapped
        : ALLOWANCE.included,
  );
  if (state === 'ready' || state === 'ready-credits' || state === 'ready-uncapped')
    return { assist: fresh, values: before, asking: false };
  if (state === 'drafting')
    return { assist: drafting(fresh, client), values: before, asking: false };
  if (state === 'failed' || state === 'failed-off')
    return { assist: failed(fresh, state === 'failed-off'), values: before, asking: false };
  const first = delivered(drafting(fresh, client), before, sample.answer, sample.notes);
  if (state !== 'accepted-dismissed' && state !== 'confirm') return { ...first, asking: false };
  let assist = accepted(first.assist, 'venueName');
  const back = dismissed(assist, 'start');
  assist = edited(back.assist, 'host');

  return {
    assist: { ...assist, said: null },
    values: { ...first.values, start: back.value as Wall, host: 'Chief & Mrs Okafor' },
    asking: state === 'confirm',
  };
}

export const assistStateOf = (raw: string | null | undefined): AssistState | null =>
  ASSIST_STATES.find((one) => one === raw) ?? null;

export const ASSIST_FORM: Record<AssistSource, FormState> = {
  ada: 'currency-from-budget',
  lucia: 'lead-none',
  bisi: 'filled',
};

export const ASSIST_BOARDS: readonly [AssistState, string, string][] = [
  [
    'ready',
    'New event · Draft with the assistant',
    'Ada Okafor’s wedding, as sc-31232 fills it: 12 of 100 included drafts left',
  ],
  [
    'ready-credits',
    'New event · a draft costs credits',
    'Included drafts used up: A draft costs 13 credits · 240 credits left',
  ],
  ['ready-uncapped', 'New event · no cap on drafts', 'A plan with no cap: no cost line'],
  ['drafting', 'New event · drafting', 'Drafting from Ada Okafor’s enquiry…, still editable'],
  ['proposed', 'New event · 6 proposed', 'The latest note moves it to the 19th, quoted'],
  [
    'accepted-dismissed',
    'New event · accepted, dismissed, edited',
    'Venue accepted, Starts back to 12 June, Hosted by edited',
  ],
  ['no-notes', 'New event · no notes', 'Lucía Fernández: From the enquiry'],
  ['nothing', 'New event · nothing to change', 'Bisi Adebayo: Still to settle only'],
  ['failed', 'New event · couldn’t draft', 'The form keeps what the enquiry says'],
  ['failed-off', 'New event · switched off meanwhile', 'The same line, no Draft button'],
  ['confirm', 'New event · proposals left', 'Create event asks first: Check them'],
];

export function valuesOf(typed: NewTyped): Values {
  return {
    name: typed.name,
    type: typed.type,
    host: typed.hosts[0]?.name ?? '',
    start: typed.start,
    end: typed.end,
    venueName: typed.venueName,
    timeZone: typed.timeZone,
  };
}

export function typedOf(values: Values, hosts: NewTyped['hosts']): Partial<NewTyped> {
  return {
    name: values.name,
    type: values.type as NewTyped['type'],
    hosts: [{ key: hosts[0]?.key ?? 0, name: values.host }, ...hosts.slice(1)],
    start: values.start,
    end: values.end,
    venueName: values.venueName,
    timeZone: values.timeZone,
  };
}

export function openedAt(state: AssistState, typed: NewTyped, client: string) {
  const opening = openingOf(state, valuesOf(typed), client);

  return { ...opening, typed: { ...typed, ...typedOf(opening.values, typed.hosts) } };
}
