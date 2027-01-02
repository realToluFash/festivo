import {
  ALLERGENS,
  type AccessNeed,
  type Allergen,
  type Diet,
  type GuestDetails,
} from '@soirely/api-client';
import {
  GUEST_NAME_MAXIMUM,
  MOST_COMPANIONS,
  NEEDS_FIELDS,
  NO_NEEDS,
  type NeedsField,
  type NeedsTyped,
  type Problem,
  accessNames,
  allergyNames,
  companionFieldWords,
  dietNames,
  formatPhone,
  nameKey,
  nameLength,
  needsInputOf,
  needsLength,
  needsProblemsOf,
  needsWords,
  ownLanguageName,
  phoneE164,
  problemsOf,
} from '@soirely/domain';

import {
  type Leaving,
  ORG_COUNTRY,
  type Reply,
  listedOf,
} from '../addingGuests/addingGuestsRules.ts';
import type { Say } from '../addingGuests/addingGuestsWords.ts';
import { type Guest, byName } from '../guestList/guestListRules.ts';
import { HOST } from '../guestPage/guestPageSample.ts';
import { type Visit, guestsIn, relisted } from '../overviewStages/overviewStagesVisit.ts';
import {
  type Keyed,
  type ListDraft,
  added,
  draftOf,
  nextKey,
  removedAt,
} from '../repeatingList/repeatingListRules.ts';
import { type ShownErrors, afterChange, shownCheck } from '../requiredFields/formErrorRules.ts';
import type { Summary } from '../requiredFields/requiredFieldsRules.ts';
import { formSays, problemLine, toFixWords } from './guestFormWords.ts';

export interface CompanionDraft extends Keyed {
  /** One the guest has already, as the guest holds them; none for one added in the form. */
  id?: string;
  name: string;
  needs: NeedsTyped;
}

export interface GuestDraft {
  fullName: string;
  greetAs: string;
  group: string | null;
  email: string;
  country: string;
  number: string;
  language: string | null;
  needs: NeedsTyped;
  companions: ListDraft<CompanionDraft>;
}

export const EMPTY_DRAFT: GuestDraft = {
  fullName: '',
  greetAs: '',
  group: null,
  email: '',
  country: ORG_COUNTRY,
  number: '',
  language: null,
  needs: NO_NEEDS,
  companions: draftOf([]),
};

export function holdsChange(draft: GuestDraft): boolean {
  return (
    [draft.fullName, draft.greetAs, draft.email, draft.number].some((one) => one.trim() !== '') ||
    draft.group != null ||
    draft.language != null ||
    draft.country !== ORG_COUNTRY ||
    draft.companions.items.length > 0 ||
    JSON.stringify(draft.needs) !== JSON.stringify(NO_NEEDS)
  );
}

export function counterShown(length: number, most: number): boolean {
  return length >= most * 0.9;
}

export function counterWords(t: Say, typed: string, most: number): string | null {
  const count = needsLength(typed);

  return counterShown(count, most) ? t('guestNeeds.noteCount', { count, most }) : null;
}

export type NeedsList = 'allergies' | 'diet' | 'access';
export type NeedCode = Allergen | Diet | AccessNeed;

export function needPressed(needs: NeedsTyped, list: NeedsList, code: NeedCode): NeedsTyped {
  const was: readonly NeedCode[] = needs[list];
  const now = was.includes(code) ? was.filter((one) => one !== code) : [...was, code];

  return { ...needs, [list]: now };
}

const FIRST_ALLERGENS: readonly Allergen[] = [
  'peanuts',
  'tree_nuts',
  'milk',
  'eggs',
  'gluten',
  'fish',
];
const REST = ALLERGENS.filter((code) => code !== 'other' && !FIRST_ALLERGENS.includes(code));
export const ALLERGEN_COUNT = FIRST_ALLERGENS.length + REST.length;

export function allergensShown(ticked: readonly Allergen[], all: boolean): Allergen[] {
  const rest = REST.filter((code) => all || ticked.includes(code));

  return [...FIRST_ALLERGENS, ...rest, 'other'];
}

export function needsCount(needs: NeedsTyped): number {
  const kept = needsInputOf(needs);
  const codes = [...kept.allergies, ...kept.diet, ...kept.access];
  const others = [kept.otherAllergy, kept.otherDiet, kept.otherAccess];

  return (
    codes.filter((code) => code !== 'other').length + others.filter((words) => words != null).length
  );
}

export function notedWords(t: Say, needs: NeedsTyped): string {
  const count = needsCount(needs);

  return count === 0 ? t('guestNeeds.noneRecorded') : t('guestNeeds.noted', { count });
}

export interface NeedChip {
  allergy: boolean;
  words: string;
}

export function chipsOf(t: Say, needs: NeedsTyped): NeedChip[] {
  const kept = needsInputOf(needs);

  return [
    ...allergyNames(t, kept).map((words) => ({ allergy: true, words })),
    ...[...dietNames(t, kept), ...accessNames(t, kept)].map((words) => ({
      allergy: false,
      words,
    })),
  ];
}

export interface CompanionWords {
  shown: string;
  remove: string;
  named: boolean;
}

export function companionWords(
  t: Say,
  lead: string,
  companions: readonly CompanionDraft[],
  at: number,
): CompanionWords {
  const names = companions.map((one) => one.name);
  const nth = names.slice(0, at + 1).filter((name) => name.trim() === '').length;
  const unnamed = nth > 1 ? formSays(t, 'unnamedNth', { nth }) : formSays(t, 'unnamed');
  const { shown, removeLabel } = companionFieldWords(t, lead, names, at, unnamed);

  return { shown, remove: removeLabel, named: names[at]?.trim() !== '' };
}

export interface CompanionEdit {
  /** Null for one who has no row yet. */
  key: number | null;
  name: string;
  needs: NeedsTyped;
}

export const NEW_COMPANION: CompanionEdit = { key: null, name: '', needs: NO_NEEDS };

export function companionKept(
  list: ListDraft<CompanionDraft>,
  { key, name, needs }: CompanionEdit,
): ListDraft<CompanionDraft> {
  if (key != null)
    return {
      ...list,
      items: list.items.map((one) => (one.key === key ? { ...one, name, needs } : one)),
    };
  if (!mayAddCompanion(list)) return list;

  return added(list, { key: nextKey(list), name, needs }, MOST_COMPANIONS);
}

export function mayAddCompanion(list: ListDraft<CompanionDraft>): boolean {
  return list.items.length < MOST_COMPANIONS;
}

export function companionRemoved(
  list: ListDraft<CompanionDraft>,
  at: number,
): ListDraft<CompanionDraft> {
  return removedAt(list, at, list.items[at]?.name.trim() ?? '');
}

export const FORM_ORDER = ['fullName', 'greetAs', 'email', 'mobile', ...NEEDS_FIELDS] as const;
export type FormField = (typeof FORM_ORDER)[number];

export const FORM_CARDS = ['who', 'contact', 'needs', 'note'] as const;
export type FormCardName = (typeof FORM_CARDS)[number];

export function cardOf(field: FormField): FormCardName {
  if (field === 'fullName' || field === 'greetAs') return 'who';
  if (field === 'email' || field === 'mobile') return 'contact';

  return field === 'note' ? 'note' : 'needs';
}

function needsErrors(t: Say, needs: NeedsTyped): ShownErrors {
  const problems = needsProblemsOf(needs);

  return Object.fromEntries(
    NEEDS_FIELDS.filter((field) => problems[field] != null).map((field) => [
      field,
      {
        kind: problems[field] === 'sayWhich' ? 'required' : 'format',
        line: needsWords(t, problems[field]) ?? '',
      },
    ]),
  );
}

function shownAs(t: Say, problem: Problem | undefined, country = '') {
  return problem == null
    ? null
    : {
        kind: problem === 'blank' ? ('required' as const) : ('format' as const),
        line: problemLine(t, problem, country),
      };
}

export function errorsOf(
  t: Say,
  countryName: (code: string) => string,
  draft: GuestDraft,
): ShownErrors {
  const problems = problemsOf({ ...draft, companions: [] });
  const fields = (['fullName', 'greetAs', 'email', 'mobile'] as const).flatMap((field) => {
    const error = shownAs(t, problems[field], countryName(draft.country));

    return error == null ? [] : [[field, error] as const];
  });

  return { ...Object.fromEntries(fields), ...needsErrors(t, draft.needs) };
}

export function companionErrors(t: Say, { name, needs }: CompanionEdit): ShownErrors {
  const error = shownAs(t, nameLength(name) > GUEST_NAME_MAXIMUM ? 'tooLong' : undefined);

  return { ...(error == null ? {} : { fullName: error }), ...needsErrors(t, needs) };
}

export function errorsAfterTyping(shown: ShownErrors, now: ShownErrors): ShownErrors {
  return FORM_ORDER.reduce(
    (errors, field) => afterChange(errors, field, now[field]?.kind !== 'required'),
    shown,
  );
}

/** Pressing an option leaves whatever was typed in. An unticked Other takes its box and its error with it, and another country can clear the number's error or change it. */
export function errorsAfterPress(shown: ShownErrors, now: ShownErrors): ShownErrors {
  return Object.fromEntries(Object.entries(now).filter(([field]) => shown[field] != null));
}

const OTHER_BOX: Partial<Record<NeedsField, readonly [section: string, option: string]>> = {
  otherAllergy: ['guestNeeds.allergies', 'guestNeeds.allergen.other'],
  otherDiet: ['guestNeeds.diet', 'guestNeeds.dietName.other'],
  otherAccess: ['guestNeeds.access', 'guestNeeds.accessName.other'],
};

export function fieldLabel(t: Say, field: string): string {
  if (field === 'fullName') return t('account.fullName');
  if (field === 'greetAs') return t('guestList.greetAs');
  if (field === 'email') return t('guestList.emailAddress');
  if (field === 'mobile') return t('guestList.mobileNumber');
  const box = OTHER_BOX[field as NeedsField];

  return box == null ? t('guestNeeds.privateNote') : box.map((key) => t(key)).join(' › ');
}

export function summaryOf(t: Say, errors: ShownErrors): Summary | null {
  const { missing, others } = shownCheck(FORM_ORDER, errors, (field) => fieldLabel(t, field));
  if (missing.length === 0) return others.length === 0 ? null : toFixWords(t, others.length);
  const fix = others.length === 0 ? '' : ` ${formSays(t, 'alsoFix', { fields: others })}`;

  return {
    title: formSays(t, 'missing', { count: missing.length }),
    body: `${missing.join(', ')}.${fix}`,
  };
}

export function nameListed(guests: readonly Guest[], name: string): boolean {
  return listedOf(guests).has(nameKey(name));
}

/** One press of Add: the event it was pressed in, the key every repeat of it carries, and the details as they stood. */
export interface Sent {
  event: string;
  key: string;
  draft: GuestDraft;
}

let presses = 0;

/** The event's seats are counted by the number after the last "g" of an id, so a new guest's comes after the sample's. */
export function newSubmission(event: string, draft: GuestDraft): Sent {
  presses += 1;

  return { event, key: `${event}.add.g${100_000 + presses}`, draft };
}

export type Save =
  | { at: 'form'; trouble: 'offline' | 'refused' | null }
  | { at: 'sending'; sent: Sent }
  | { at: 'checking' | 'unknown'; sent: Sent; replays: boolean }
  | { at: 'retrying'; sent: Sent }
  | { at: 'saved'; sent: Sent };

export const FILLING: Save = { at: 'form', trouble: null };

export function addPressed(save: Save, sent: () => Sent): Save {
  return save.at === 'form' ? { at: 'sending', sent: sent() } : save;
}

export function checkedAgain(save: Save): Save {
  return save.at === 'unknown' ? { ...save, at: 'checking' } : save;
}

export function retried(save: Save): Save {
  return save.at === 'unknown' && save.replays ? { at: 'retrying', sent: save.sent } : save;
}

/** Only an answer to this save's own key is heard. Offline is said only of a press that never left the phone, and Not added only of a refusal. */
export function heard(save: Save, key: string, reply: Reply): Save {
  if (save.at === 'form' || save.at === 'saved' || save.sent.key !== key) return save;
  const { sent } = save;
  if (reply === 'saved') return { at: 'saved', sent };
  if (reply === 'refused') return { at: 'form', trouble: 'refused' };
  if (save.at === 'unknown') return save;
  if (save.at === 'sending' && reply === 'unsent') return { at: 'form', trouble: 'offline' };
  const replays = reply !== 'spent' && (save.at !== 'checking' || save.replays);

  return { at: save.at === 'sending' ? 'checking' : 'unknown', sent, replays };
}

export const waits = (save: Save): boolean =>
  save.at === 'sending' || save.at === 'checking' || save.at === 'retrying';

export const held = (save: Save): boolean => save.at !== 'form';

export function leaving(save: Save, draft: GuestDraft): Leaving {
  if (waits(save)) return 'wait';
  if (save.at === 'unknown') return 'unconfirmed';

  return save.at === 'form' && holdsChange(draft) ? 'discard' : 'close';
}

function phoneOf({ number, country }: GuestDraft): string | null {
  return number.trim() === '' ? null : phoneE164(number, country);
}

export interface WhatYouSent {
  rows: readonly { label: string; value: string }[];
  needs: { label: string; chips: readonly NeedChip[] } | null;
  note: string | null;
  companions: readonly { words: string; named: boolean; chips: readonly NeedChip[] }[];
}

export function whatYouSent(t: Say, draft: GuestDraft): WhatYouSent {
  const phone = phoneOf(draft);
  const rows = [
    { label: fieldLabel(t, 'fullName'), value: draft.fullName.trim() },
    { label: fieldLabel(t, 'greetAs'), value: draft.greetAs.trim() },
    { label: t('guestGroups.group'), value: draft.group ?? '' },
    { label: fieldLabel(t, 'email'), value: draft.email.trim() },
    { label: fieldLabel(t, 'mobile'), value: phone == null ? '' : formatPhone(phone) },
    { label: t('language.label'), value: ownLanguageName(draft.language) ?? '' },
  ];
  const chips = chipsOf(t, draft.needs);
  const { items } = draft.companions;

  return {
    rows: rows.filter(({ value }) => value !== ''),
    needs:
      chips.length === 0
        ? null
        : { label: `${t('guestNeeds.needs')} · ${notedWords(t, draft.needs)}`, chips },
    note: needsInputOf(draft.needs).note,
    companions: items.map((one, at) => {
      const { shown, named } = companionWords(t, draft.fullName, items, at);

      return { words: shown, named, chips: chipsOf(t, one.needs) };
    }),
  };
}

export function guestMade(
  t: Say,
  { key, draft }: Sent,
  now: string,
): { guest: Guest; details: GuestDetails } {
  const { items } = draft.companions;
  const idOf = (at: number) => `${key}.${at + 1}`;
  const kept = needsInputOf(draft.needs);
  const name = draft.fullName.trim();

  return {
    guest: {
      id: key,
      name,
      reply: 'noReply',
      invited: false,
      group: draft.group,
      allergies: allergyNames(t, kept),
      needs: [...dietNames(t, kept), ...accessNames(t, kept)],
      companions: items.map((one, at) => ({
        id: idOf(at),
        name: one.name.trim() || null,
        allergies: allergyNames(t, needsInputOf(one.needs)),
      })),
      changed: false,
    },
    details: {
      id: key,
      fullName: name,
      greetAs: draft.greetAs.trim() || null,
      group: draft.group == null ? null : { id: draft.group, name: draft.group },
      email: draft.email.trim() || null,
      mobile: phoneOf(draft),
      language: draft.language,
      chosenLanguage: null,
      messageLanguage: draft.language,
      organisationLanguage: 'en',
      reply: 'noReply',
      repliedAt: null,
      invitation: null,
      needs: kept,
      companions: items.map((one, at) => ({
        id: idOf(at),
        fullName: one.name.trim() || null,
        state: 'notYetInvited',
        coming: true,
        namedByGuest: false,
        needs: needsInputOf(one.needs),
      })),
      added: { at: now, by: HOST },
      optOuts: { email: null, texts: null, whatsApp: null },
      whatsAppConsent: null,
      replyReceipts: [],
    },
  };
}

/** The guest joins the event Add was pressed in, whatever is open now, and once, however often its save is confirmed. */
export function joined(t: Say, visit: Visit, sent: Sent): Visit {
  const { event, key } = sent;
  const guests = guestsIn(visit, event);
  if (guests == null || guests.some((one) => one.id === key)) return visit;
  const now = visit.events[event]?.told.now ?? visit.now ?? '';
  const { guest, details } = guestMade(t, sent, now);
  const next = relisted(visit, event, byName([...guests, guest]));

  return {
    ...next,
    pages: { ...next.pages, [event]: { ...next.pages[event], [key]: details } },
  };
}
