import {
  ALLERGENS,
  type Allergen,
  GW,
  NEEDS_FIELDS,
  NO_NEEDS,
  NW,
  type Needs,
  type NeedsField,
  accessNames,
  allergyNames,
  dietNames,
  needsLines,
  needsOf,
  savedNeeds,
} from '../guests/GuestNeeds.ts';
import {
  START_COUNTRY,
  addHoldsChange,
  addedGuest,
  emailCheck,
  greetAsProblem,
  nameProblem,
  namedBlanks,
  phoneCheck,
} from '../guests/GuestsModel.ts';
import { type GuestLanguage, type SampleGuest, languageName } from '../guests/GuestsSample.ts';
import { W, say } from '../guests/GuestsWords.ts';
import type { ShownError, ShownErrors } from '../requiredFields/formErrorRules.ts';
import type { Check, Summary } from '../requiredFields/requiredFieldsRules.ts';
import {
  type Keyed,
  type ListDraft,
  draftOf,
  removedAt,
} from '../repeatingList/repeatingListRules.ts';

/** sc-190495's Add guest copy inventory, 22 Dec 2026: the English of the lines settled for this form. */
export const AW = {
  title: 'Add guest',
  add: 'Add',
  nameEnough: 'A full name is enough.',
  sendsNothing: 'Adding a guest sends no message or invitation.',
  aboutName: 'About Full name',
  companionName: 'Companion’s full name',
  companionNameHelp: 'Leave blank if you do not know the name yet.',
  unnamed: 'Companion with no name yet',
  unnamedRemoved: 'Companion removed.',
  offlineDetail: 'Your details are kept in this form. Tap ‘Add’ when you are back online.',
  who: 'Who',
  contact: 'Contact',
  companion: 'Companion',
  done: 'Done',
  paste: 'Paste',
  showAll: `Show all ${ALLERGENS.length - 1}`,
  showFewer: 'Show fewer',
} as const;

export const COMPANIONS_MOST = 10;

export const FIRST_ALLERGENS: readonly Allergen[] = [
  'peanuts',
  'tree_nuts',
  'milk',
  'eggs',
  'gluten',
  'fish',
];

/** The chips Allergies shows: folded, a ticked one outside the first six stays, and Other allergy is always last. */
export function allergensShown(ticked: readonly Allergen[], all: boolean): Allergen[] {
  const rest = ALLERGENS.filter((code) => code !== 'other' && !FIRST_ALLERGENS.includes(code));

  return [
    ...FIRST_ALLERGENS,
    ...(all ? rest : rest.filter((code) => ticked.includes(code))),
    'other',
  ];
}

/** Allergies, Diet and Access only: Other counts once its own words are not blank, and the private note never does. */
export function needsCount(needs: Needs): number {
  return allergyNames(needs).length + dietNames(needs).length + accessNames(needs).length;
}

export function needsNoted(needs: Needs): string {
  const count = needsCount(needs);

  return count === 0 ? NW.noneRecorded : NW.noted(count);
}

export function counterShown(count: number, most: number): boolean {
  return count >= most * 0.9;
}

export interface CompanionDraft extends Keyed {
  name: string;
  needs: Needs;
}

export interface GuestDraft {
  name: string;
  greetAs: string;
  email: string;
  country: string;
  number: string;
  language: GuestLanguage | null;
  group: string | null;
  needs: Needs;
  companions: readonly CompanionDraft[];
}

export const EMPTY_DRAFT: GuestDraft = {
  name: '',
  greetAs: '',
  email: '',
  country: START_COUNTRY,
  number: '',
  language: null,
  group: null,
  needs: NO_NEEDS,
  companions: [],
};

/** A row's words: the name, or whose guest they are with no number (pm #202195). */
export function rowName(name: string, host: string): string {
  if (name.trim() !== '') return name.trim();

  return host.trim() === '' ? AW.unnamed : say.guestOf(host.trim());
}

/** What a screen reader and Undo call a row: two unnamed places keep different names, as the saved guest's do. */
export function spokenName(
  companions: readonly CompanionDraft[],
  host: string,
  at: number,
): string {
  const names = companions.map((one) => one.name.trim());
  if (names[at] !== '') return names[at] ?? '';
  if (host.trim() !== '') return namedBlanks(names, host.trim())[at] ?? '';
  const nth = names.slice(0, at + 1).filter((name) => name === '').length;

  return nth > 1 ? `${AW.unnamed} · ${nth}` : AW.unnamed;
}

/** Not the shared list's words: a guest who is not saved yet has nothing that stays (pm #202939). */
export function removalLine(name: string): string {
  return name.trim() === '' ? AW.unnamedRemoved : `${name.trim()} removed.`;
}

export function holdsChange(draft: GuestDraft): boolean {
  return addHoldsChange({
    texts: [draft.name, draft.greetAs, draft.email, draft.number],
    country: draft.country,
    language: draft.language,
    companions: draft.companions.length,
    needs: JSON.stringify(draft.needs) !== JSON.stringify(NO_NEEDS),
    group: draft.group != null,
  });
}

/** Every place counts, named or not (pm #202202). */
export function addedLine(name: string, companions: number): string {
  if (companions === 0) return say.added(name);

  return `Added ${name} and ${say.companions(companions)}.`;
}

let submissions = 0;

/** One key for each press of Add that is sent, across every opening of the form; Check again and Send again keep it. */
export function newSubmission(): string {
  submissions += 1;

  return `added-refined-${submissions}`;
}

/** Each field that was sent, in the form's order; needs, companions and the note have shapes of their own. */
export function sentRows(sent: GuestDraft, phone: string | null): [label: string, value: string][] {
  const rows: [string, string][] = [
    [W.fullName, sent.name.trim()],
    [W.greetAs, sent.greetAs.trim()],
    [GW.group, sent.group ?? ''],
    [W.emailAddress, sent.email.trim()],
    [W.mobileNumber, phone ?? ''],
    [W.language, languageName(sent.language) ?? ''],
  ];

  return rows.filter(([, value]) => value !== '');
}

/** The guest one submission makes, however often it is sent: the caller's one `key`. */
export function guestOf(draft: GuestDraft, key: string, phone: string | null): SampleGuest {
  const made = addedGuest(key, {
    name: draft.name,
    email: draft.email,
    phone,
    language: draft.language,
    greetAs: draft.greetAs,
    companions: draft.companions.map((one) => one.name),
  });

  return {
    ...made,
    group: draft.group,
    needs: savedNeeds(draft.needs),
    companions: made.companions.map((one, at) => ({
      ...one,
      needs: savedNeeds(draft.companions[at]?.needs ?? NO_NEEDS),
    })),
  };
}

export const FORM_ORDER = ['name', 'greetAs', 'email', 'number', ...NEEDS_FIELDS] as const;
export type FormField = (typeof FORM_ORDER)[number];

export const FIELD_LABELS: Record<FormField, string> = {
  name: W.fullName,
  greetAs: W.greetAs,
  email: W.emailAddress,
  number: W.mobileNumber,
  otherAllergy: 'Allergies › Other allergy',
  otherDiet: 'Diet › Other',
  otherAccess: 'Access › Other',
  note: NW.privateNote,
};

export function needsErrors(needs: Needs): Partial<Record<NeedsField, ShownError>> {
  const lines = needsLines(needs);
  const found: Partial<Record<NeedsField, ShownError>> = {};
  for (const field of NEEDS_FIELDS) {
    const line = lines[field];
    if (line != null) found[field] = { kind: line === NW.sayWhich ? 'required' : 'format', line };
  }

  return found;
}

export function problemsOf(draft: GuestDraft): ShownErrors {
  const found: Partial<Record<FormField, ShownError>> = { ...needsErrors(draft.needs) };
  const name = nameProblem(draft.name);
  const greetAs = greetAsProblem(draft.greetAs);
  const email = emailCheck(draft.email);
  const number = phoneCheck(draft.number, draft.country);
  if (name != null) found.name = { kind: name === W.nameBlank ? 'required' : 'format', line: name };
  if (greetAs != null) found.greetAs = { kind: 'format', line: greetAs };
  if (email != null) found.email = { kind: 'format', line: email };
  if (number != null) found.number = { kind: 'format', line: number };

  return found;
}

export function fixSummary(check: Check): Summary | null {
  const count = check.others.length;
  if (check.missing.length > 0 || count === 0) return null;

  return {
    title: count === 1 ? 'One field needs fixing' : `${count} fields need fixing`,
    body: 'Nothing was saved.',
  };
}

export const KELECHI: GuestDraft = {
  ...EMPTY_DRAFT,
  name: 'Kelechi Nwosu',
  greetAs: 'Auntie Kelechi',
  email: 'kelechi.nwosu@gmail.com',
  number: '7700 900418',
  group: 'Bride’s side',
  needs: needsOf({
    allergies: ['peanuts', 'tree_nuts'],
    access: ['other'],
    otherAccess: 'A seat away from the band',
    note: 'Hard of hearing in the left ear.',
  }),
  companions: [
    {
      key: 1,
      name: 'Obinna Eze',
      needs: needsOf({ allergies: ['sesame'], diet: ['vegetarian'] }),
    },
    { key: 2, name: '', needs: NO_NEEDS },
  ],
};

const TEN = [
  'Obinna Eze',
  'Adaeze Eze',
  'Chidi Eze',
  'Ebuka Eze',
  'Ngozi Eze',
  'Uzoma Eze',
  'Zara Eze',
  '',
  '',
  '',
];

const STARTS = {
  blank: EMPTY_DRAFT,
  filled: KELECHI,
  otherBlank: { ...KELECHI, needs: { ...KELECHI.needs, otherAccess: '   ' } },
  otherRefused: { ...KELECHI, needs: { ...KELECHI.needs, otherAccess: '   ' } },
  companion: KELECHI,
  companionBlank: KELECHI,
  unnamed: {
    ...KELECHI,
    companions: [1, 2, 3].map((key) => ({ key, name: '', needs: NO_NEEDS })),
  },
  ten: {
    ...KELECHI,
    companions: TEN.map((name, at) => ({
      key: at + 1,
      name,
      needs: at === 0 ? (KELECHI.companions[0]?.needs ?? NO_NEEDS) : NO_NEEDS,
    })),
  },
  removedNamed: KELECHI,
  removedUnnamed: KELECHI,
  noName: { ...KELECHI, name: '' },
  wrong: { ...KELECHI, email: 'kelechi.nwosu@gmail', number: '7700 90' },
  duplicate: { ...EMPTY_DRAFT, name: 'Marta Silva' },
  discard: KELECHI,
  offline: KELECHI,
  checking: KELECHI,
  unconfirmed: KELECHI,
  noResend: KELECHI,
  refused: KELECHI,
  refusedSame: { ...EMPTY_DRAFT, name: 'Marta Silva' },
  added: { ...EMPTY_DRAFT, name: 'Kelechi Nwosu' },
  addedOne: { ...KELECHI, companions: [{ key: 1, name: '', needs: NO_NEEDS }] },
  addedTwo: KELECHI,
} satisfies Record<string, GuestDraft>;

export type AddGuestState = keyof typeof STARTS;

export const ADD_GUEST_STATES = Object.keys(STARTS) as AddGuestState[];

export const stateOf = (raw?: string): AddGuestState =>
  ADD_GUEST_STATES.find((state) => state === raw) ?? 'blank';

export const startDraft = (state: AddGuestState): GuestDraft => STARTS[state];

const REMOVED: Partial<Record<AddGuestState, number>> = { removedNamed: 0, removedUnnamed: 1 };

export function startList(state: AddGuestState): ListDraft<CompanionDraft> {
  const { name, companions } = startDraft(state);
  const list = draftOf(companions);
  const at = REMOVED[state];

  return at == null ? list : removedAt(list, at, spokenName(companions, name, at));
}

/** The states that open on Guests once the add is known to be saved, by the first answer or by the check. */
export const opensAdded = (state: AddGuestState): boolean =>
  state === 'added' || state === 'addedOne' || state === 'addedTwo';
