import {
  type EventFormField,
  type Typed as GuestTyped,
  eventFormProblems,
  hostProblems,
  newEventHosts,
  problemsOf,
} from '@soirely/domain';

import { type InContent, type InScroll, offsetIntoView } from '../../kit/keyboard.ts';
import { W } from '../events/EventsWords.ts';
import { BLANK, FILLED, type NewTyped, draftOf } from '../events/NewEventModel.ts';
import {
  NEEDS_FIELDS,
  NO_NEEDS,
  NW,
  type Needs,
  type NeedsField,
  needsLines,
} from '../guests/GuestNeeds.ts';
import { type ShownError, type ShownErrors, afterChange, shownCheck } from './formErrorRules.ts';

export type RequiredForm = 'newEvent' | 'addGuest';

/** sc-190501 adds a required field put right while another is still refused, New event with only Ends left to fill, a wrong email left, and a server refusal. */
export type RequiredState =
  'start' | 'refused' | 'filled' | 'oneFixed' | 'endsMissing' | 'badEmail' | 'serverRefused';

const STATES: readonly RequiredState[] = [
  'start',
  'refused',
  'filled',
  'oneFixed',
  'endsMissing',
  'badEmail',
  'serverRefused',
];

interface Refused {
  label: string;
  missing: boolean;
}

export interface Check {
  missing: string[];
  others: string[];
}

const EMPTY_PROBLEMS: ReadonlySet<string> = new Set([
  'nameBlank',
  'typeMissing',
  'startMissing',
  'endMissing',
  'currencyBlank',
  'hostBlank',
  'blank',
]);

const EVENT_LABELS: Record<EventFormField, string> = {
  name: W.eventName,
  type: W.type,
  startsAt: W.starts,
  endsAt: W.ends,
  venueName: W.venueName,
  venueAddress: 'Address',
  arrivalNote: 'Arrival note',
  timeZone: W.timeZone,
  currency: W.currency,
};

const ABOVE_HOSTS: ReadonlySet<EventFormField> = new Set(['name', 'type']);

function eventProblemsOf(typed: NewTyped): Partial<Record<EventFormField, string>> {
  const found: Partial<Record<EventFormField, string>> = {};
  for (const one of eventFormProblems({
    draft: draftOf(typed),
    venue: {
      name: typed.venueName,
      address: typed.venueAddress,
      addressId: null,
      note: typed.note,
    },
    timeZone: typed.timeZone,
    currency: typed.currency,
  }))
    found[one.field] = one.problem;

  return found;
}

/** The fields the domain refuses when they are left empty, found by asking it about a form with nothing in it. */
const EVENT_REQUIRED: ReadonlySet<EventFormField> = new Set(
  Object.entries(eventProblemsOf({ ...BLANK, timeZone: '', currency: '' }))
    .filter(([, problem]) => EMPTY_PROBLEMS.has(problem))
    .map(([field]) => field as EventFormField),
);

/** A problem the domain gives a field left empty, which the form shows as a required error rather than a format one. */
export function emptyProblem(problem: unknown): boolean {
  return typeof problem === 'string' && EMPTY_PROBLEMS.has(problem);
}

export function eventFieldRequired(field: EventFormField): boolean {
  return EVENT_REQUIRED.has(field);
}

/** A lone Host 1 left empty is dropped on create; once there are two rows, every row needs a name (newEventHosts). */
export function hostsRequired(hosts: NewTyped['hosts']): boolean {
  return newEventHosts(hosts.map((row) => ({ ...row, name: '' }))).length > 0;
}

export function hostLabel(at: number): string {
  return `Host ${at + 1}`;
}

/** Every refusal Create makes, in the order New event shows its fields: about, hosts, then the rest. */
export function eventCheck(typed: NewTyped): Check {
  const problems = eventProblemsOf(typed);
  const sent = newEventHosts(typed.hosts);
  const hosts: Refused[] =
    sent.length === 0
      ? []
      : hostProblems(typed.hosts.map((row) => row.name)).flatMap((one, at) =>
          one == null ? [] : [{ label: hostLabel(at), missing: one.problem === 'hostBlank' }],
        );
  const fields = (above: boolean): Refused[] =>
    (Object.keys(EVENT_LABELS) as EventFormField[])
      .filter((field) => ABOVE_HOSTS.has(field) === above && problems[field] != null)
      .map((field) => ({
        label: EVENT_LABELS[field],
        missing: EMPTY_PROBLEMS.has(problems[field] ?? ''),
      }));

  return split([...fields(true), ...hosts, ...fields(false)]);
}

/** Where focus may land on New event, in the order it shows its fields: about, each host row by its key, then the rest (sc-190501). */
export function eventOrder(typed: NewTyped): string[] {
  const fields = Object.keys(EVENT_LABELS) as EventFormField[];

  return [
    ...fields.filter((field) => ABOVE_HOSTS.has(field)),
    ...typed.hosts.map((row) => `host-${row.key}`),
    ...fields.filter((field) => !ABOVE_HOSTS.has(field)),
  ];
}

export function eventLabelOf(typed: NewTyped, key: string): string {
  const at = typed.hosts.findIndex((row) => `host-${row.key}` === key);

  return at >= 0 ? hostLabel(at) : (EVENT_LABELS[key as EventFormField] ?? key);
}

/** Which refused keys are refused only for being empty now: a required error clears once its key leaves this set. */
export function eventEmpty(typed: NewTyped): ReadonlySet<string> {
  const empty = new Set<string>();
  for (const [field, problem] of Object.entries(eventProblemsOf(typed)))
    if (emptyProblem(problem)) empty.add(field);
  if (newEventHosts(typed.hosts).length > 0)
    hostProblems(typed.hosts.map((row) => row.name)).forEach((one, at) => {
      if (one?.problem === 'hostBlank') empty.add(`host-${typed.hosts[at]?.key}`);
    });

  return empty;
}

export function eventStart(state: RequiredState): NewTyped {
  const filled: NewTyped = { ...FILLED, hosts: [{ key: 0, name: 'Adaeze Obi' }] };
  if (state === 'filled') return filled;
  if (state === 'endsMissing') return { ...filled, end: { date: '', time: '' } };
  const refused: NewTyped = {
    ...BLANK,
    venueName: 'The Ashcombe Rooms',
    hosts: [{ key: 0, name: 'Adaeze Obi' }],
  };
  if (state === 'refused') return refused;
  if (state === 'oneFixed') return { ...refused, name: FILLED.name };

  return BLANK;
}

export interface GuestDraft {
  fullName: string;
  greetAs: string;
  email: string;
  mobile: string;
  language: string | null;
  companions: string[];
}

const GUEST_LABELS: Record<string, string> = {
  fullName: 'Full name',
  greetAs: 'Greet as',
  email: 'Email address',
  mobile: 'Mobile number',
};

export const GUEST_COUNTRY = 'GB';

function guestTyped(draft: GuestDraft): GuestTyped {
  return {
    fullName: draft.fullName,
    greetAs: draft.greetAs,
    email: draft.email,
    country: GUEST_COUNTRY,
    number: draft.mobile,
    companions: draft.companions,
    language: draft.language,
  };
}

export function guestProblems(draft: GuestDraft) {
  return problemsOf(guestTyped(draft));
}

const BLANK_GUEST: GuestDraft = {
  fullName: '',
  greetAs: '',
  email: '',
  mobile: '',
  language: null,
  companions: [],
};

const GUEST_REQUIRED: ReadonlySet<string> = new Set(
  Object.entries(guestProblems(BLANK_GUEST))
    .filter(([, problem]) => typeof problem === 'string' && EMPTY_PROBLEMS.has(problem))
    .map(([key]) => key),
);

export function guestFieldRequired(key: string): boolean {
  return GUEST_REQUIRED.has(key);
}

/** A number of a length the United Kingdom uses that the server's parser still refuses: a landline, not a mobile. */
export const SERVER_REFUSED_MOBILE = '01632 960000';

/** The API's phone_invalid refusal, as it reads for a United Kingdom number. */
export const MOBILE_REFUSED =
  'That is not a mobile number for United Kingdom. Check it and try again.';

/** The demo stands in for the server's number check: past +44 or its 0, a United Kingdom mobile number is 10 digits from 7. */
export function serverRefusesMobile(mobile: string): boolean {
  const digits = mobile.replace(/\D/g, '');
  const national = digits.replace(/^(00)?44/, '').replace(/^0/, '');

  return digits !== '' && !(national.length === 10 && national.startsWith('7'));
}

const GUEST_LINES: Record<string, string> = {
  blank: 'Enter their full name.',
  tooLong: 'Shorten the name to 200 characters or fewer.',
  greetAsTooLong: 'Shorten the greeting to 40 characters or fewer.',
  emailShape: 'That does not look like an email address. Check it has an @ and a domain.',
  phoneTooShort: 'That number is too short for the United Kingdom.',
  phoneTooLong: 'That number is too long for the United Kingdom.',
  noCountry: 'Choose the country this number is from.',
};

/** A box in Needs is named in the summary by where it sits; its own label is a question (sc-190516). */
const NEEDS_LABELS: Record<NeedsField, string> = {
  otherAllergy: `${NW.allergies} › ${NW.allergen('other')}`,
  otherDiet: `${NW.diet} › ${NW.dietName('other')}`,
  otherAccess: `${NW.access} › ${NW.accessName('other')}`,
  note: NW.privateNote,
};

export function isNeed(key: string): key is NeedsField {
  return (NEEDS_FIELDS as readonly string[]).includes(key);
}

export function guestOrder(draft: GuestDraft): string[] {
  return [
    ...Object.keys(GUEST_LABELS),
    ...NEEDS_FIELDS,
    ...draft.companions.map((_, at) => `companion-${at}`),
  ];
}

export function guestLabelOf(key: string): string {
  if (isNeed(key)) return NEEDS_LABELS[key];

  return GUEST_LABELS[key] ?? `Companion ${Number(key.slice('companion-'.length)) + 1}`;
}

export function guestLineOf(problem: unknown): string {
  if (typeof problem === 'string') return GUEST_LINES[problem] ?? problem;

  return (problem as { refused: string }).refused;
}

/** What Add guest refuses now, each as a required error or one about the value (sc-190501). */
export function guestErrors(draft: GuestDraft, needs: Needs): ShownErrors {
  const found: Record<string, ShownError> = {};
  for (const [key, problem] of Object.entries(guestProblems(draft)))
    found[key] = {
      kind: emptyProblem(problem) ? 'required' : 'format',
      line: guestLineOf(problem),
    };
  for (const [key, line] of Object.entries(needsLines(needs)))
    found[key] = { kind: needs[key as NeedsField].trim() === '' ? 'required' : 'format', line };

  return found;
}

/** A need's error goes as its words pass the rules or Other is unticked, and a required one as soon as anything is typed. */
export function afterNeeds(errors: ShownErrors, needs: Needs): ShownErrors {
  const lines = needsLines(needs);
  const standing: ShownErrors = Object.fromEntries(
    Object.entries(errors).filter(([key]) => !isNeed(key) || lines[key] != null),
  );

  return NEEDS_FIELDS.reduce(
    (left, key) => afterChange(left, key, needs[key].trim() !== ''),
    standing,
  );
}

export function guestCheck(draft: GuestDraft, needs: Needs = NO_NEEDS): Check {
  return shownCheck(guestOrder(draft), guestErrors(draft, needs), guestLabelOf);
}

const TYPED_GUEST: GuestDraft = { ...BLANK_GUEST, email: 'bimpe.adeyemi@gmail.com' };

export function guestStart(state: RequiredState): GuestDraft {
  if (state === 'filled') return { ...TYPED_GUEST, fullName: 'Bimpe Adeyemi' };
  if (state === 'badEmail')
    return { ...BLANK_GUEST, fullName: 'Bimpe Adeyemi', email: 'bimpe@gmail' };
  if (state === 'serverRefused')
    return { ...BLANK_GUEST, fullName: 'Bimpe Adeyemi', mobile: SERVER_REFUSED_MOBILE };

  return state === 'refused' ? TYPED_GUEST : BLANK_GUEST;
}

function split(refused: readonly Refused[]): Check {
  return {
    missing: refused.filter((one) => one.missing).map((one) => one.label),
    others: refused.filter((one) => !one.missing).map((one) => one.label),
  };
}

export interface Summary {
  title: string;
  body: string;
}

/** The notice at the form's top while a required value is missing: the exact count, the labels, then any other field the save refused. */
export function summaryOf(check: Check): Summary | null {
  const { missing, others } = check;
  if (missing.length === 0) return null;

  return {
    title:
      missing.length === 1
        ? '1 required field is missing'
        : `${missing.length} required fields are missing`,
    body: `${missing.join(', ')}.${others.length === 0 ? '' : ` Also fix: ${others.join(', ')}.`}`,
  };
}

export function eventFootLine(check: Check): string | null {
  const count = check.others.length;
  if (check.missing.length > 0 || count === 0) return null;

  return count === 1
    ? '1 field needs fixing, so nothing was sent.'
    : `${count} fields need fixing, so nothing was sent.`;
}

export function guestReadLine(check: Check): string | null {
  const count = check.others.length;
  if (check.missing.length > 0 || count === 0) return null;

  return count === 1
    ? 'One field needs fixing. Nothing was saved.'
    : `${count} fields need fixing. Nothing was saved.`;
}

export const REQUIRED_WORD = 'Required';

export function markOf(required: boolean): string | undefined {
  return required ? REQUIRED_WORD : undefined;
}

export function formOf(value: string | undefined): RequiredForm | null {
  return value === 'newEvent' || value === 'addGuest' ? value : null;
}

export function stateOf(value: string | undefined): RequiredState {
  return STATES.find((state) => state === value) ?? 'start';
}

/** Where a refused save scrolls to: nowhere with the field in sight, to the summary and the field where both fit, else to the field. */
export function refusedOffset(field: InScroll, summary: InContent | null): number | null {
  const to = offsetIntoView(field);
  if (to == null || summary == null) return to;
  const height = field.contentY + field.height - summary.contentY;
  if (height > field.shown) return to;
  const margin = Math.min(field.margin, (field.shown - height) / 2);

  return offsetIntoView({ ...field, contentY: summary.contentY, height, margin }) ?? to;
}
