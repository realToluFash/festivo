import {
  type Allergen,
  type Diet,
  GUEST_GROUP_NAME_MAXIMUM,
  type ImportCounts,
  type ImportRow,
} from '@soirely/api-client';
import {
  type CountryCode,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
} from 'libphonenumber-js/max';

import { emailProblem } from './forms.ts';
import { COMPANIONS_MAXIMUM, GUEST_NAME_MAXIMUM, nameLength } from './guestForm.ts';
import { foldedName, groupNameLength } from './guestGroups.ts';
import { IMPORT_ROWS_MOST, importRowProblems } from './guestImportRows.ts';
import { formatPhone, phoneOutOfLength } from './phone.ts';
import type { PastedGuestRow } from './pastedGuestList.ts';
import { upToVisible } from './visibleText.ts';

export const IMPORT_BYTES_MOST = 5 * 1024 * 1024;

export const IMPORT_EXTENSIONS = ['xlsx', 'xls', 'ods', 'csv', 'tsv'] as const;

export type ImportMeaning =
  'name' | 'email' | 'phone' | 'group' | 'companions' | 'dietary' | 'note' | 'skip';

export const IMPORT_MEANINGS: readonly ImportMeaning[] = [
  'name',
  'email',
  'phone',
  'group',
  'companions',
  'dietary',
  'note',
  'skip',
];

export interface ImportColumn {
  heading: string;
  firsts: readonly string[];
  meaning: ImportMeaning | null;
  how: 'heading' | 'chose' | null;
}

/** One row of the chosen sheet: its number in the file, the headings being row 1. */
export interface SheetRow {
  row: number;
  cells: readonly string[];
}

export interface ReadSheet {
  headings: readonly string[];
  rows: readonly SheetRow[];
}

const HEADINGS: Readonly<Record<Exclude<ImportMeaning, 'skip'>, readonly string[]>> = {
  name: [
    'name',
    'full name',
    'fullname',
    'guest',
    'guest name',
    'guests',
    'nombre',
    'nombre completo',
    'nombre y apellidos',
    'invitado',
    'nom',
    'nom complet',
    'prenom et nom',
    'nom et prenom',
    'invite',
    'nome',
    'nome completo',
    'convidado',
  ],
  email: [
    'email',
    'e-mail',
    'mail',
    'email address',
    'e-mail address',
    'correo',
    'correo electronico',
    'courriel',
    'adresse e-mail',
    'adresse email',
    'adresse mail',
    'endereco de email',
    'endereco de e-mail',
  ],
  phone: [
    'phone',
    'mobile',
    'mobile number',
    'phone number',
    'cell',
    'cell phone',
    'telephone',
    'tel',
    'telefono',
    'movil',
    'celular',
    'numero',
    'portable',
    'numero de telephone',
    'telefone',
    'telemovel',
    'numero de telefone',
  ],
  group: ['group', 'grupo', 'groupe', 'side', 'party'],
  companions: [
    'companions',
    'companion',
    'plus ones',
    'plus one',
    '+1',
    'plus-ones',
    'acompanantes',
    'acompanante',
    'accompagnants',
    'accompagnant',
    'acompanhantes',
    'acompanhante',
  ],
  dietary: [
    'dietary',
    'diet',
    'dietary needs',
    'dietary requirements',
    'allergies',
    'dieta',
    'alergias',
    'regime',
    'regime alimentaire',
    'restrictions alimentaires',
    'restricciones alimentarias',
    'restricoes alimentares',
  ],
  note: [
    'note',
    'notes',
    'comment',
    'comments',
    'nota',
    'notas',
    'remarque',
    'remarques',
    'commentaire',
    'commentaires',
    'observaciones',
    'observacoes',
    'comentarios',
  ],
};

function headingKey(text: string): string {
  return foldedName(text).replaceAll(/[_.:]/gu, ' ').replaceAll(/\s+/gu, ' ').trim();
}

export function headingMeaning(heading: string): ImportMeaning | null {
  const key = headingKey(heading);

  for (const [meaning, words] of Object.entries(HEADINGS)) {
    if (words.includes(key)) return meaning as ImportMeaning;
  }

  return null;
}

/** Each column with its heading, its first three values and its meaning; only the first column a heading matches as Full name is taken as it. */
export function columnsOf(sheet: ReadSheet): ImportColumn[] {
  const width = Math.max(sheet.headings.length, ...sheet.rows.map((one) => one.cells.length));
  let named = false;

  return Array.from({ length: width }, (_, at) => {
    let meaning = headingMeaning(sheet.headings[at] ?? '');
    if (meaning === 'name') {
      if (named) meaning = null;
      named = true;
    }

    return {
      heading: sheet.headings[at] ?? '',
      firsts: sheet.rows.slice(0, 3).map((one) => one.cells[at] ?? ''),
      meaning,
      how: meaning == null ? null : 'heading',
    };
  });
}

export function chooseMeaning(
  columns: readonly ImportColumn[],
  at: number,
  meaning: ImportMeaning,
): ImportColumn[] {
  return columns.map((column, index) =>
    index === at ? { ...column, meaning, how: 'chose' } : column,
  );
}

export type ColumnsMissing =
  { kind: 'undecided'; count: number } | { kind: 'noName' } | { kind: 'twoNames' } | null;

export function columnsMissing(columns: readonly ImportColumn[]): ColumnsMissing {
  const undecided = columns.filter((column) => column.meaning == null).length;
  if (undecided > 0) return { kind: 'undecided', count: undecided };
  const names = columns.filter((column) => column.meaning === 'name').length;
  if (names === 0) return { kind: 'noName' };
  if (names > 1) return { kind: 'twoNames' };

  return null;
}

export function firstColumnMissing(columns: readonly ImportColumn[]): number {
  const missing = columnsMissing(columns);
  if (missing == null) return -1;
  if (missing.kind === 'undecided') return columns.findIndex((column) => column.meaning == null);
  if (missing.kind === 'twoNames') {
    const first = columns.findIndex((column) => column.meaning === 'name');
    return columns.findIndex((column, at) => at > first && column.meaning === 'name');
  }

  return 0;
}

export function columnCounts(columns: readonly ImportColumn[]): {
  matched: number;
  ignored: number;
  toDecide: number;
} {
  return {
    matched: columns.filter((column) => column.meaning != null && column.meaning !== 'skip').length,
    ignored: columns.filter((column) => column.meaning === 'skip').length,
    toDecide: columns.filter((column) => column.meaning == null).length,
  };
}

export type ProblemKind =
  | 'noName'
  | 'longName'
  | 'email'
  | 'noCode'
  | 'phoneLength'
  | 'phoneInvalid'
  | 'phoneChoices'
  | 'rowDrop'
  | 'companions'
  | 'dietary'
  | 'group'
  | 'twice'
  | 'onList'
  | 'gone'
  | 'refused';

export type FixOutcome = 'create' | 'drop' | 'skip' | 'update' | 'merge';

export interface Draft {
  row: number;
  fullName: string;
  email: string | null;
  mobile: { countryCode: string; number: string } | null;
  companions: number;
  allergies: readonly Allergen[];
  diet: readonly Diet[];
  note: string | null;
  group: { id: string } | { name: string } | null;
  update: string | null;
}

/** One fix: `key` names its words, `value` fills them, `done` fills them once decided when it differs, `patch` is what it changes on the row. */
export interface ImportFix {
  key: string;
  value?: string | number;
  done?: string;
  outcome: FixOutcome;
  patch?: Partial<Omit<Draft, 'row'>>;
}

export interface ProblemDetail {
  count?: number;
  typed?: string;
  suggestion?: string | null;
  country?: string | null;
  too?: 'short' | 'long';
  multipleNumbers?: boolean;
  code?: string;
  ambiguous?: boolean;
  first?: number;
  same?: 'email' | 'mobile';
  listed?: string;
  field?: string;
  group?: string;
  verb?: RefusedVerb;
}

export interface ImportProblem {
  id: string;
  row: number;
  name: string | null;
  kind: ProblemKind;
  detail: ProblemDetail;
  inFile: string;
  fixes: readonly ImportFix[];
}

export const DROP_FIX: ImportFix = { key: 'drop', outcome: 'drop' };

const EMPTY_PHONE_FIX: ImportFix = {
  key: 'phoneEmpty',
  outcome: 'create',
  patch: { mobile: null },
};

export interface Analysis {
  drafts: readonly Draft[];
  problems: readonly ImportProblem[];
}

export interface ListedGuest {
  id: string;
  fullName: string;
  email: string | null;
  mobile: string | null;
}

export interface ImportContext {
  groups: readonly { id: string; name: string }[];
  guests: readonly ListedGuest[];
  /** The country a number with no code is most likely from when no number in the file names one. */
  homeCountry: string | null;
  /** Rows the API refused because the guest they updated was deleted, each with that guest's id (sc-129650). */
  gone?: ReadonlyMap<number, string>;
}

const NAME_SHOWN = 36;

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  quatro: 4,
};

export function likelyNumbers(text: string): number[] {
  const found: number[] = [];
  const words = foldedName(text).match(/\d+|\p{L}+/gu) ?? [];

  for (const word of words) {
    const count = /^\d+$/u.test(word) ? Number(word) : (NUMBER_WORDS[word] ?? 0);
    if (count >= 1 && count <= COMPANIONS_MAXIMUM && !found.includes(count)) found.push(count);
  }

  return found;
}

const DIET_WORDS: Readonly<Record<Exclude<Diet, 'other'>, readonly string[]>> = {
  vegetarian: ['vegetarian', 'veggie', 'vegetariano', 'vegetariana', 'vegetarien', 'vegetarienne'],
  vegan: ['vegan', 'vegano', 'vegana', 'vegetalien', 'vegetalienne', 'vegane'],
  pescatarian: [
    'pescatarian',
    'pescetarian',
    'pescatariano',
    'pescetariano',
    'pescetarien',
    'pescetarienne',
  ],
  halal: ['halal'],
  kosher: ['kosher', 'casher', 'kasher', 'kosher food'],
  no_pork: ['no pork', 'sin cerdo', 'sans porc', 'sem porco', 'pork free'],
  no_beef: ['no beef', 'sin ternera', 'sans boeuf', 'sem carne de vaca', 'beef free'],
  no_alcohol: ['no alcohol', 'sin alcohol', 'sans alcool', 'sem alcool', 'teetotal'],
};

const ALLERGEN_WORDS: Readonly<Record<Exclude<Allergen, 'other'>, readonly string[]>> = {
  gluten: ['gluten', 'coeliac', 'celiac', 'celiaco', 'celiaca', 'coeliaque'],
  crustaceans: ['crustacean', 'crustaceans', 'shellfish', 'crustaceos', 'crustaces', 'marisco'],
  eggs: ['egg', 'eggs', 'huevo', 'huevos', 'oeuf', 'oeufs', 'ovo', 'ovos'],
  fish: ['fish', 'pescado', 'poisson', 'peixe'],
  peanuts: ['peanut', 'peanuts', 'cacahuete', 'cacahuetes', 'mani', 'arachide', 'amendoim'],
  soybeans: ['soy', 'soya', 'soja'],
  milk: ['milk', 'dairy', 'lactose', 'leche', 'lactosa', 'lait', 'leite'],
  tree_nuts: [
    'nut',
    'nuts',
    'tree nuts',
    'frutos secos',
    'nueces',
    'noix',
    'nozes',
    'fruits a coque',
  ],
  celery: ['celery', 'apio', 'celeri', 'aipo'],
  mustard: ['mustard', 'mostaza', 'moutarde', 'mostarda'],
  sesame: ['sesame', 'sesamo', 'gergelim'],
  sulphites: ['sulphite', 'sulphites', 'sulfite', 'sulfites', 'sulfitos'],
  lupin: ['lupin', 'altramuz', 'tremoco'],
  molluscs: ['mollusc', 'molluscs', 'mollusk', 'mollusks', 'moluscos', 'mollusques'],
};

const ALLERGY_CUES = [
  'allergy',
  'allergic',
  'allergies',
  'alergia',
  'alergico',
  'alergica',
  'allergie',
  'allergique',
  'anaphylaxis',
  'intolerance',
  'intolerant',
];

function dietOf(part: string): Diet | null {
  for (const [code, words] of Object.entries(DIET_WORDS)) {
    if (words.includes(part)) return code as Diet;
  }

  return null;
}

function allergensIn(part: string): Allergen[] {
  const words = ` ${part.replaceAll(/[^\p{L}\d ]/gu, ' ').replaceAll(/\s+/gu, ' ')} `;
  const found: Allergen[] = [];

  for (const [code, names] of Object.entries(ALLERGEN_WORDS)) {
    if (names.some((name) => words.includes(` ${name} `))) found.push(code as Allergen);
  }

  return found;
}

interface DietaryRead {
  allergies: Allergen[];
  diet: Diet[];
  open: { text: string; allergens: Allergen[]; diet: Diet | null }[];
}

/** A dietary cell, split on commas, semicolons and slashes: a diet named alone, or an allergen named with an allergy, is read; anything else needs the host. */
export function readDietary(cell: string): DietaryRead {
  const read: DietaryRead = { allergies: [], diet: [], open: [] };

  for (const raw of cell.split(/[,;/\n]/u)) {
    const text = raw.trim();
    if (text === '') continue;
    const part = foldedName(text)
      .replaceAll(/[!?.]+/gu, '')
      .trim();
    if (
      ['none', 'no', 'n/a', 'na', '-', 'ninguna', 'nada', 'aucun', 'aucune', 'nenhuma'].includes(
        part,
      )
    )
      continue;
    const diet = dietOf(part);
    if (diet != null) {
      if (!read.diet.includes(diet)) read.diet.push(diet);
      continue;
    }
    const allergens = allergensIn(part);
    const cued = ALLERGY_CUES.some((cue) => part.includes(cue));
    if (allergens.length > 0 && cued) {
      for (const one of allergens) if (!read.allergies.includes(one)) read.allergies.push(one);
      continue;
    }
    read.open.push({ text, allergens, diet: null });
  }

  return read;
}

const DOMAIN_TYPOS: Readonly<Record<string, string>> = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmai.com': 'hotmail.com',
  'hotamil.com': 'hotmail.com',
  'yahooo.com': 'yahoo.com',
  'yaho.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'outlok.com': 'outlook.com',
  'outloo.com': 'outlook.com',
  'iclod.com': 'icloud.com',
  'icoud.com': 'icloud.com',
};

const TLD_TYPOS: Readonly<Record<string, string>> = {
  con: 'com',
  cmo: 'com',
  ocm: 'com',
  comm: 'com',
  vom: 'com',
  xom: 'com',
  cpm: 'com',
};

export function emailSuggestion(typed: string): string | null {
  const address = typed.trim().replaceAll(/\s+/gu, '').replace(/,/gu, '.');
  const at = address.lastIndexOf('@');
  if (at <= 0) return null;
  const local = address.slice(0, at);
  let domain = address.slice(at + 1).toLowerCase();
  const dot = domain.lastIndexOf('.');
  if (dot > 0) {
    const tld = domain.slice(dot + 1);
    const fixed = TLD_TYPOS[tld];
    if (fixed != null) domain = `${domain.slice(0, dot)}.${fixed}`;
  }
  domain = DOMAIN_TYPOS[domain] ?? domain;
  const suggested = `${local}@${domain}`;

  return suggested.toLowerCase() === typed.trim().toLowerCase() || emailProblem(suggested) != null
    ? null
    : suggested;
}

const PHONE_COUNTRIES: ReadonlySet<string> = new Set(getCountries());

function phoneCountry(country: string | null): CountryCode | null {
  return country != null && PHONE_COUNTRIES.has(country) ? (country as CountryCode) : null;
}

type NumberRead =
  | { kind: 'ok'; mobile: NonNullable<Draft['mobile']> }
  | { kind: 'length'; too: 'short' | 'long'; country: CountryCode | null }
  | { kind: 'invalid'; country: CountryCode | null };

type PhoneRead =
  { kind: 'none' } | { kind: 'noCode'; typed: string } | (NumberRead & { typed: string });

function readPhone(cell: string): PhoneRead {
  const typed = cell.trim();
  if (typed === '') return { kind: 'none' };
  const international = typed.replace(/^00/u, '+');
  if (!international.startsWith('+')) return { kind: 'noCode', typed };

  return { ...readNumber(international), typed };
}

function readNumber(typed: string, home?: CountryCode): NumberRead {
  const parsed = parsePhoneNumberFromString(
    typed,
    home == null ? { extract: false } : { defaultCountry: home, extract: false },
  );
  const country =
    parsed?.country ??
    parsed?.getPossibleCountries()[0] ??
    mainCountry(parsed?.countryCallingCode) ??
    home ??
    null;

  if (
    country != null &&
    parsed?.isValid() === true &&
    (home == null || parsed.countryCallingCode === getCountryCallingCode(home))
  ) {
    return { kind: 'ok', mobile: { countryCode: country, number: parsed.number } };
  }

  const too = phoneOutOfLength(typed, home);
  if (too != null && validatePhoneNumberLength(typed, home) !== 'INVALID_COUNTRY') {
    return { kind: 'length', too, country };
  }

  return { kind: 'invalid', country };
}

function readLocal(typed: string, country: CountryCode | null): NumberRead {
  return country == null ? { kind: 'invalid', country } : readNumber(typed, country);
}

const SHARED_CODES: Readonly<Record<string, CountryCode>> = {
  '1': 'US',
  '7': 'RU',
  '39': 'IT',
  '44': 'GB',
  '47': 'NO',
  '61': 'AU',
  '212': 'MA',
  '262': 'RE',
  '290': 'SH',
  '358': 'FI',
  '590': 'GP',
  '599': 'CW',
};

function mainCountry(code: string | undefined): CountryCode | null {
  if (code == null) return null;
  const shared = SHARED_CODES[code];
  if (shared != null) return shared;
  const using = getCountries().filter((country) => getCountryCallingCode(country) === code);

  return using.length === 1 ? (using[0] ?? null) : null;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, at) => at);

  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j] ?? 0;
      row[j] = Math.min(
        above + 1,
        (row[j - 1] ?? 0) + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }

  return row[b.length] ?? 0;
}

export function closestGroup<T extends { name: string }>(
  groups: readonly T[],
  typed: string,
): T | null {
  const key = foldedName(typed).replaceAll(/[^\p{L}\d]/gu, '');
  let best: T | null = null;
  let bestDistance = Infinity;

  for (const group of groups) {
    const theirs = foldedName(group.name).replaceAll(/[^\p{L}\d]/gu, '');
    const distance = editDistance(key, theirs);
    if (distance < bestDistance) {
      best = group;
      bestDistance = distance;
    }
  }

  return best != null && bestDistance <= Math.max(2, Math.floor(key.length / 4)) ? best : null;
}

function cellsOf(
  row: SheetRow,
  columns: readonly ImportColumn[],
  meaning: ImportMeaning,
): string[] {
  return columns
    .map((column, at) => (column.meaning === meaning ? (row.cells[at] ?? '').trim() : ''))
    .filter((cell) => cell !== '');
}

function mostCommonCountry(phones: readonly PhoneRead[]): CountryCode | null {
  const counts = new Map<string, { country: CountryCode; count: number }>();

  for (const one of phones) {
    const country =
      one.kind === 'ok'
        ? phoneCountry(one.mobile.countryCode)
        : one.kind === 'invalid'
          ? one.country
          : null;
    if (country == null) continue;
    const code = getCountryCallingCode(country);
    const previous = counts.get(code);
    counts.set(code, { country: previous?.country ?? country, count: (previous?.count ?? 0) + 1 });
  }

  let best: { country: CountryCode; count: number } | null = null;
  for (const one of counts.values()) if (best == null || one.count > best.count) best = one;

  return best?.country ?? null;
}

export function callingCodeOf(country: string): string {
  const known = phoneCountry(country);

  return known == null ? '' : `+${getCountryCallingCode(known)}`;
}

/** A name past the maximum is shown cut, as the Fix rows demo has it, so it never fills the row. */
export function shownName(name: string): string {
  return nameLength(name) > GUEST_NAME_MAXIMUM
    ? `${upToVisible(name.trim(), NAME_SHOWN).trimEnd()}…`
    : name;
}

const PASTE_COLUMNS = (['name', 'phone', 'email', 'companions'] as const).map(
  (meaning): ImportColumn => ({ meaning, heading: '', firsts: [], how: null }),
);

export function analysePastedImport(
  rows: readonly PastedGuestRow[],
  decisions: Decisions,
  context: ImportContext,
  refused: Refusals,
): Analysis {
  const sheet = rows.map((row) => ({
    row: row.row,
    cells: [row.name ?? '', row.numbers[0] ?? '', row.email ?? '', String(row.companions)],
  }));
  const analysis = analyse(sheet, PASTE_COLUMNS, context, { rows, decisions });

  return withRefusals(analysis, refused, sheet, PASTE_COLUMNS);
}

function readCandidate(typed: string, phone: PhoneRead, country: CountryCode | null): NumberRead {
  if (phone.kind === 'noCode') return readLocal(typed, country);
  return phone.kind === 'none' ? { kind: 'invalid', country: null } : phone;
}

export function analyse(
  rows: readonly SheetRow[],
  columns: readonly ImportColumn[],
  context: ImportContext,
  pasted?: { rows: readonly PastedGuestRow[]; decisions: Decisions },
): Analysis {
  const phones = rows.map((row) => readPhone(cellsOf(row, columns, 'phone')[0] ?? ''));
  const home = phoneCountry(context.homeCountry);
  const common = (pasted == null ? mostCommonCountry(phones) : null) ?? home;
  const goneIds = new Set(context.gone?.values());
  const guests = context.guests.filter((guest) => !goneIds.has(guest.id));
  const byEmail = new Map<string, number>();
  const byMobile = new Map<string, number>();
  const drafts: Draft[] = [];
  const problems: ImportProblem[] = [];

  rows.forEach((row, index) => {
    const found: Omit<ImportProblem, 'id' | 'row' | 'name'>[] = [];
    const nameCell = cellsOf(row, columns, 'name')[0] ?? '';
    const emailCell = cellsOf(row, columns, 'email')[0] ?? '';
    const numbers = pasted?.rows[index]?.numbers ?? [];
    const picked = pasted?.decisions[`${row.row}:phoneChoices`];
    const phone = phones[index] ?? { kind: 'none' };
    const candidates =
      numbers.length > 1
        ? numbers.map((typed, at) => ({
            typed,
            read: readCandidate(typed, at === 0 ? phone : readPhone(typed), home),
          }))
        : [];
    const choices = candidates.flatMap(({ typed, read }) =>
      read.kind === 'ok'
        ? [
            {
              typed,
              fix: {
                key: 'useNumber',
                value: formatPhone(read.mobile.number),
                outcome: 'create' as const,
                patch: { mobile: read.mobile },
              },
            },
          ]
        : [],
    );
    const chosen = choices.find(({ fix }) => fixId(fix) === picked);
    const local =
      phone.kind === 'noCode' && candidates.length === 0 ? readLocal(phone.typed, common) : null;
    const added = local?.kind === 'ok' ? local.mobile : null;
    const firstCandidate = candidates[0];
    const draft: Draft = {
      row: row.row,
      fullName: nameCell,
      email: null,
      mobile: phone.kind === 'ok' && candidates.length === 0 ? phone.mobile : null,
      companions: 0,
      allergies: [],
      diet: [],
      note: null,
      group: null,
      update: null,
    };

    if (emailCell !== '') {
      const suggestion = pasted == null ? emailSuggestion(emailCell) : null;
      const shaped = emailProblem(emailCell) == null;
      if (shaped && suggestion == null) draft.email = emailCell;
      else
        found.push({
          kind: 'email',
          detail: { typed: emailCell, suggestion },
          inFile: emailCell,
          fixes: [
            ...(suggestion == null
              ? []
              : [
                  {
                    key: 'suggest',
                    value: suggestion,
                    outcome: 'create' as const,
                    patch: { email: suggestion },
                  },
                ]),
            ...(shaped
              ? [{ key: 'asTyped', outcome: 'create' as const, patch: { email: emailCell } }]
              : []),
            { key: 'emailEmpty', outcome: 'create', patch: { email: null } },
          ],
        });
    }

    if (choices.length > 0) {
      found.push({
        kind: 'phoneChoices',
        detail: { count: numbers.length },
        inFile: numbers.join(' / '),
        fixes: choices.map(({ fix }) => fix),
      });
    } else if (candidates.some(({ read }) => read.kind !== 'length') || phone.kind === 'invalid') {
      found.push({
        kind: 'phoneInvalid',
        detail: { multipleNumbers: numbers.length > 1 },
        inFile:
          firstCandidate == null && phone.kind === 'invalid' ? phone.typed : numbers.join(' / '),
        fixes: [EMPTY_PHONE_FIX],
      });
    } else if (firstCandidate?.read.kind === 'length') {
      const { too, country } = firstCandidate.read;
      found.push({
        kind: 'phoneLength',
        detail: { too, country },
        inFile: firstCandidate.typed,
        fixes: [EMPTY_PHONE_FIX],
      });
    } else if (phone.kind === 'noCode') {
      found.push({
        kind: 'noCode',
        detail: {
          code: common == null ? '' : callingCodeOf(common),
          ...(pasted == null ? {} : { country: home }),
        },
        inFile: phone.typed,
        fixes: [
          ...(added == null || common == null
            ? []
            : [
                {
                  key: 'addCode',
                  value: callingCodeOf(common),
                  done: formatPhone(added.number),
                  outcome: 'create' as const,
                  patch: { mobile: added },
                },
              ]),
          EMPTY_PHONE_FIX,
        ],
      });
    } else if (phone.kind === 'length') {
      found.push({
        kind: 'phoneLength',
        detail: { too: phone.too, country: phone.country },
        inFile: phone.typed,
        fixes: [EMPTY_PHONE_FIX],
      });
    }

    if (pasted != null && found[0]?.kind === 'email' && found.length > 1)
      found.push(...found.splice(0, 1));

    if (nameCell === '') {
      const usable =
        draft.email ?? (emailCell !== '' && emailProblem(emailCell) == null ? emailCell : null);
      const phoneText =
        chosen?.typed ??
        numbers[0] ??
        (phone.kind === 'ok' ? phone.mobile.number : phone.kind === 'none' ? null : phone.typed);
      found.unshift({
        kind: 'noName',
        detail: {},
        inFile: [emailCell, (cellsOf(row, columns, 'phone')[0] ?? '').trim()]
          .filter((one) => one !== '')
          .join(' · '),
        fixes: [
          ...(usable == null
            ? []
            : [
                {
                  key: 'useEmail',
                  value: usable,
                  outcome: 'create' as const,
                  patch: { fullName: usable },
                },
              ]),
          ...(usable == null && phoneText != null
            ? [
                {
                  key: 'usePhone',
                  value: phoneText,
                  outcome: 'create' as const,
                  patch: { fullName: phoneText },
                },
              ]
            : []),
        ],
      });
    } else if (nameLength(nameCell) > GUEST_NAME_MAXIMUM) {
      const cut = upToVisible(nameCell.trim(), GUEST_NAME_MAXIMUM).trim();
      found.unshift({
        kind: 'longName',
        detail: { count: nameLength(nameCell) },
        inFile: shownName(nameCell),
        fixes: [
          { key: 'cut', value: GUEST_NAME_MAXIMUM, outcome: 'create', patch: { fullName: cut } },
        ],
      });
    }

    const companionsCell = cellsOf(row, columns, 'companions')[0] ?? '';
    if (/^\s*\d+\s*$/u.test(companionsCell) && Number(companionsCell) <= COMPANIONS_MAXIMUM)
      draft.companions = Number(companionsCell);
    else if (companionsCell !== '')
      found.push({
        kind: 'companions',
        detail: {},
        inFile: companionsCell,
        fixes: [
          ...likelyNumbers(companionsCell).map((count) => ({
            key: 'companions',
            value: count,
            outcome: 'create' as const,
            patch: { companions: count },
          })),
          { key: 'companionsNone', outcome: 'create', patch: { companions: 0 } },
        ],
      });

    const notes = cellsOf(row, columns, 'note');
    const dietaryCell = cellsOf(row, columns, 'dietary').join(', ');
    const dietary = readDietary(dietaryCell);
    draft.allergies = dietary.allergies;
    draft.diet = dietary.diet;
    draft.note = notes.length === 0 ? null : notes.join(' · ');
    if (dietary.open.length > 0) {
      const text = dietary.open.map((one) => one.text).join(', ');
      const allergens = [...new Set(dietary.open.flatMap((one) => one.allergens))].filter(
        (one) => !dietary.allergies.includes(one),
      );
      const noted = [draft.note, text].filter((one) => one != null).join(' · ');
      found.push({
        kind: 'dietary',
        detail: { typed: text, ambiguous: allergens.length > 0 },
        inFile: text,
        fixes: [
          ...(allergens.length === 0
            ? []
            : [
                {
                  key: 'allergy',
                  value: allergens.join(','),
                  outcome: 'create' as const,
                  patch: { allergies: [...dietary.allergies, ...allergens] },
                },
                {
                  key: 'preference',
                  value: text,
                  outcome: 'create' as const,
                  patch: { note: noted },
                },
              ]),
          { key: 'noteOnly', value: text, outcome: 'create', patch: { note: noted } },
        ],
      });
    }

    const groupCell = cellsOf(row, columns, 'group')[0] ?? '';
    if (groupCell !== '') {
      const same = context.groups.find((group) => foldedName(group.name) === foldedName(groupCell));
      if (same != null) draft.group = { id: same.id };
      else {
        const closest = closestGroup(context.groups, groupCell);
        found.push({
          kind: 'group',
          detail: { typed: groupCell, suggestion: closest?.name ?? null },
          inFile: groupCell,
          fixes: [
            ...(closest == null
              ? []
              : [
                  {
                    key: 'closest',
                    value: closest.name,
                    outcome: 'create' as const,
                    patch: { group: { id: closest.id } },
                  },
                ]),
            ...(groupNameLength(groupCell) <= GUEST_GROUP_NAME_MAXIMUM
              ? [
                  {
                    key: 'createGroup',
                    value: groupCell.trim(),
                    outcome: 'create' as const,
                    patch: { group: { name: groupCell.trim() } },
                  },
                ]
              : []),
          ],
        });
      }
    }

    const phoneCell = (cellsOf(row, columns, 'phone')[0] ?? '').trim();
    const email = (draft.email ?? '').toLowerCase();
    const phoneDecision = pasted?.decisions[`${row.row}:noCode`];
    const possibleMobile =
      numbers.length === 1 && phoneDecision !== 'phoneEmpty' ? (draft.mobile ?? added) : null;
    const mobile =
      pasted == null
        ? (draft.mobile?.number ?? '')
        : (chosen?.fix.patch.mobile.number ?? possibleMobile?.number ?? '');
    const dropped = pasted?.decisions[`${row.row}:rowDrop`] === 'drop';

    const listed = dropped
      ? undefined
      : guests.find(
          (guest) =>
            (email !== '' && guest.email != null && guest.email.toLowerCase() === email) ||
            (mobile !== '' && guest.mobile === mobile),
        );
    const firstByEmail = email === '' ? undefined : byEmail.get(email);
    const firstByMobile = mobile === '' ? undefined : byMobile.get(mobile);
    const fileDetail = {
      ...(groupCell.trim() === '' ? {} : { group: groupCell.trim() }),
      ...(dietaryCell === '' ? {} : { typed: dietaryCell }),
    };
    if (dropped) {
      found.push({ kind: 'rowDrop', detail: {}, inFile: '', fixes: [] });
    } else if (listed != null) {
      const same = email !== '' && listed.email?.toLowerCase() === email ? 'email' : 'mobile';
      found.push({
        kind: 'onList',
        detail: { listed: listed.fullName, same, ...fileDetail },
        inFile: [emailCell.trim(), phoneCell].filter((one) => one !== '').join(' · '),
        fixes: [
          { key: 'skip', outcome: 'skip' },
          { key: 'update', outcome: 'update', patch: { update: listed.id } },
        ],
      });
    } else if (context.gone?.has(row.row) === true) {
      found.push({
        kind: 'gone',
        detail: fileDetail,
        inFile: [emailCell.trim(), phoneCell].filter((one) => one !== '').join(' · '),
        fixes: [{ key: 'addNew', outcome: 'create' }],
      });
    } else if (firstByEmail != null || firstByMobile != null) {
      const first = firstByEmail ?? firstByMobile ?? row.row;
      found.push({
        kind: 'twice',
        detail: { first, same: firstByEmail != null ? 'email' : 'mobile' },
        inFile: firstByEmail != null ? emailCell.trim() : phoneCell,
        fixes: [{ key: 'keepOne', value: first, outcome: 'merge' }],
      });
    }
    if (!dropped && !(listed != null && pasted?.decisions[`${row.row}:onList`] === 'skip')) {
      if (email !== '' && !byEmail.has(email)) byEmail.set(email, row.row);
      if (mobile !== '' && !byMobile.has(mobile)) byMobile.set(mobile, row.row);
    }

    drafts.push(draft);
    for (const one of found)
      problems.push({
        ...one,
        id:
          pasted != null && one.kind === 'twice'
            ? `${row.row}:twice:${String(one.detail.first)}`
            : `${row.row}:${one.kind}`,
        row: row.row,
        name: nameCell === '' ? null : shownName(nameCell),
      });
  });

  return { drafts, problems };
}

const FIELD_OF_KIND: Readonly<Record<ProblemKind, string | null>> = {
  noName: 'fullName',
  longName: 'fullName',
  email: 'email',
  noCode: 'mobile',
  phoneLength: 'mobile',
  phoneInvalid: 'mobile',
  phoneChoices: 'mobile',
  rowDrop: null,
  companions: 'companions',
  dietary: 'needs',
  group: 'group',
  twice: null,
  onList: null,
  gone: null,
  refused: null,
};

/** The press a refusal answered, kept with each refused field so its sentence never follows a later press (sc-130913). */
export type RefusedVerb = Exclude<ImportVerb, 'nothing'>;

/** Every field the API refused in this import, by row, each with the press that refused it. */
export type Refusals = ReadonlyMap<number, ReadonlyMap<string, RefusedVerb>>;

/** The refusals once a press is refused too: its rows join the earlier ones, which none of it takes back (sc-132259). */
export function addRefusals(
  was: Refusals,
  rows: ReadonlyMap<number, ReadonlySet<string>>,
  verb: RefusedVerb,
): Refusals {
  const next = new Map(was);

  for (const [row, fields] of rows) {
    const known = new Map(next.get(row));
    for (const field of fields) known.set(field, verb);
    next.set(row, known);
  }

  return next;
}

/** A field the API refused that the device found nothing wrong with: each field as a problem of its own, with what can be left out. */
export function withRefusals(
  analysis: Analysis,
  refused: Refusals,
  rows: readonly SheetRow[],
  columns: readonly ImportColumn[],
): Analysis {
  const problems = [...analysis.problems];

  for (const [row, fields] of refused) {
    const draft = analysis.drafts.find((one) => one.row === row);
    const sheetRow = rows.find((one) => one.row === row);
    if (draft == null || sheetRow == null) continue;
    const found = new Set(
      problems.filter((one) => one.row === row).map((one) => FIELD_OF_KIND[one.kind]),
    );
    for (const [field, verb] of fields) {
      if (field === 'listed' || field === 'update' || found.has(field)) continue;
      const empties: Partial<Record<string, ImportFix>> = {
        email: { key: 'emailEmpty', outcome: 'create', patch: { email: null } },
        mobile: { key: 'phoneEmpty', outcome: 'create', patch: { mobile: null } },
        needs: {
          key: 'needsEmpty',
          outcome: 'create',
          patch: { allergies: [], diet: [], note: null },
        },
        group: { key: 'groupEmpty', outcome: 'create', patch: { group: null } },
      };
      const fix = empties[field];
      problems.push({
        id: `${row}:refused:${field}`,
        row,
        name: draft.fullName === '' ? null : shownName(draft.fullName),
        kind: 'refused',
        detail: { field, verb },
        inFile: inFileOf(sheetRow, columns, field),
        fixes: fix == null ? [] : [fix],
      });
    }
  }

  return { drafts: analysis.drafts, problems };
}

/** The decisions left once the API refused fields the host had already decided a fix for, so those rows open again in Fix rows. */
export function undecideRefused(
  analysis: Analysis,
  decisions: Decisions,
  refused: ReadonlyMap<number, ReadonlySet<string>>,
): Decisions {
  const reopened = new Set(
    analysis.problems
      .filter((one) => {
        const fields = refused.get(one.row);
        if (one.kind === 'onList') return fields?.has('update') === true;
        const field = FIELD_OF_KIND[one.kind];
        return field != null && fields?.has(field) === true;
      })
      .map((one) => one.id),
  );

  return Object.fromEntries(Object.entries(decisions).filter(([id]) => !reopened.has(id)));
}

/** The guest each row refused with `update` was updating, so the reloaded list never matches the row to them again. */
export function goneGuests(
  analysis: Analysis,
  decisions: Decisions,
  refused: ReadonlyMap<number, ReadonlySet<string>>,
): Map<number, string> {
  const gone = new Map<number, string>();

  for (const problem of analysis.problems) {
    if (problem.kind !== 'onList' || refused.get(problem.row)?.has('update') !== true) continue;
    const id = decidedFix(problem, analysis.problems, decisions)?.patch?.update;
    if (id != null) gone.set(problem.row, id);
  }

  return gone;
}

function inFileOf(row: SheetRow, columns: readonly ImportColumn[], field: string): string {
  const first = (meaning: ImportMeaning) => cellsOf(row, columns, meaning)[0] ?? '';
  switch (field) {
    case 'email':
      return first('email');
    case 'mobile':
      return first('phone');
    case 'group':
      return first('group');
    case 'companions':
      return first('companions');
    case 'needs':
      return [...cellsOf(row, columns, 'dietary'), ...cellsOf(row, columns, 'note')].join(', ');
    default:
      return shownName(first('name'));
  }
}

export type Decisions = Readonly<Record<string, string>>;

/** What a decision records: the fix's key, and its number where one problem offers several, as companions do. */
export function fixId(fix: ImportFix): string {
  return fix.key === 'companions' || fix.key === 'useNumber'
    ? `${fix.key}:${String(fix.value)}`
    : fix.key;
}

export function fixesOf(problem: ImportProblem): readonly ImportFix[] {
  return [...problem.fixes, DROP_FIX];
}

/** The fix a problem was given, or the drop or skip its row was given through another of its problems. */
export function decidedFix(
  problem: ImportProblem,
  problems: readonly ImportProblem[],
  decisions: Decisions,
): ImportFix | null {
  const own = decisions[problem.id];
  if (own != null) return fixesOf(problem).find((fix) => fixId(fix) === own) ?? null;

  for (const other of problems) {
    if (other.row !== problem.row || other.id === problem.id) continue;
    const theirs = decisions[other.id];
    const fix = theirs == null ? null : fixesOf(other).find((one) => fixId(one) === theirs);
    if (fix != null && (fix.outcome === 'drop' || fix.outcome === 'skip')) return fix;
  }

  return null;
}

export function decide(decisions: Decisions, id: string, key: string): Decisions {
  return { ...decisions, [id]: key };
}

export function undecide(decisions: Decisions, id: string): Decisions {
  return Object.fromEntries(Object.entries(decisions).filter(([at]) => at !== id));
}

export type ImportFilter = 'all' | 'open' | 'decided';

export const IMPORT_FILTERS: readonly ImportFilter[] = ['all', 'open', 'decided'];

export function shownProblems(
  problems: readonly ImportProblem[],
  decisions: Decisions,
  filter: ImportFilter,
): ImportProblem[] {
  if (filter === 'all') return [...problems];
  const decided = filter === 'decided';
  const closed = closedRows(problems, decisions);

  return problems.filter((problem) => !stillOpen(problem, decisions, closed) === decided);
}

function closedRows(problems: readonly ImportProblem[], decisions: Decisions): Set<number> {
  const closed = new Set<number>();
  for (const problem of problems) {
    const own = decisions[problem.id];
    if (own == null) continue;
    const fix = fixesOf(problem).find((one) => fixId(one) === own);
    if (fix?.outcome === 'drop' || fix?.outcome === 'skip') closed.add(problem.row);
  }

  return closed;
}

const LIKE_KINDS: ReadonlySet<ProblemKind> = new Set<ProblemKind>(['noCode', 'group', 'dietary']);

/** Letter for letter, ends trimmed: a looser match would put a fix on a row whose own buttons never offered it (sc-147758). */
function likeKey(problem: ImportProblem, fix: ImportFix): string | null {
  if (!LIKE_KINDS.has(problem.kind) || fix.outcome === 'drop') return null;
  const like = problem.kind === 'noCode' ? '' : problem.inFile.trim();

  return [problem.kind, like, fixId(fix), String(fix.value ?? '')].join('\n');
}

function ownFix(problem: ImportProblem, decisions: Decisions): ImportFix | null {
  const own = decisions[problem.id];

  return own == null ? null : (fixesOf(problem).find((fix) => fixId(fix) === own) ?? null);
}

function stillOpen(
  problem: ImportProblem,
  decisions: Decisions,
  closed: ReadonlySet<number>,
): boolean {
  return ownFix(problem, decisions) == null && !closed.has(problem.row);
}

export function likeProblems(
  problems: readonly ImportProblem[],
  decisions: Decisions,
  id: string,
): string[] {
  const at = problems.find((problem) => problem.id === id);
  const fix = at == null ? null : ownFix(at, decisions);
  const key = at == null || fix == null ? null : likeKey(at, fix);
  if (key == null) return [];
  const closed = closedRows(problems, decisions);

  return problems
    .filter(
      (other) =>
        other.id !== id &&
        stillOpen(other, decisions, closed) &&
        other.fixes.some((one) => likeKey(other, one) === key),
    )
    .map((other) => other.id);
}

export function applyLike(decisions: Decisions, ids: readonly string[], key: string): Decisions {
  return { ...decisions, ...Object.fromEntries(ids.map((id) => [id, key])) };
}

export interface Bulk {
  key: string;
  ids: readonly string[];
}

export type Bulks = Readonly<Record<string, Bulk>>;

/** The problems a press decided that are still decided by it, which Undo all returns. */
export function stillBulk(bulk: Bulk | undefined, decisions: Decisions): string[] {
  return bulk == null ? [] : bulk.ids.filter((id) => decisions[id] === bulk.key);
}

export function forgetProblem(bulks: Bulks, id: string): Bulks {
  return Object.fromEntries(
    Object.entries(bulks)
      .filter(([at]) => at !== id)
      .map(([at, bulk]) => [at, { ...bulk, ids: bulk.ids.filter((one) => one !== id) }]),
  );
}

export interface UndonePress {
  decisions: Decisions;
  bulks: Bulks;
  back: readonly string[];
}

export function undoPress(decisions: Decisions, bulks: Bulks, id: string): UndonePress {
  const back = stillBulk(bulks[id], decisions);
  const gone = new Set(back);
  const left = Object.fromEntries(Object.entries(bulks).filter(([at]) => at !== id));

  return {
    decisions: Object.fromEntries(Object.entries(decisions).filter(([at]) => !gone.has(at))),
    bulks: back.reduce(forgetProblem, left),
    back,
  };
}

export type LikeOffer = { kind: 'apply' | 'undoAll'; count: number } | null;

/** How many problems still to decide offer each fix, counted once per screen so a 5,000-row file never walks every row per row. */
export type LikeCounts = ReadonlyMap<string, number>;

export function likeCounts(problems: readonly ImportProblem[], decisions: Decisions): LikeCounts {
  const closed = closedRows(problems, decisions);
  const counts = new Map<string, number>();
  for (const problem of problems) {
    if (!stillOpen(problem, decisions, closed)) continue;
    for (const fix of problem.fixes) {
      const key = likeKey(problem, fix);
      if (key != null) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  return counts;
}

export function likeOffer(
  problem: ImportProblem,
  decisions: Decisions,
  bulks: Bulks,
  counts: LikeCounts,
): LikeOffer {
  const back = stillBulk(bulks[problem.id], decisions);
  if (back.length > 0) return { kind: 'undoAll', count: back.length };
  const fix = ownFix(problem, decisions);
  const key = fix == null ? null : likeKey(problem, fix);
  const count = key == null ? 0 : (counts.get(key) ?? 0);

  return count > 0 ? { kind: 'apply', count } : null;
}

/** Still to decide keeps the problem just decided in view while it offers a press (sc-147758). */
export function shownHeld(
  problems: readonly ImportProblem[],
  decisions: Decisions,
  filter: ImportFilter,
  held: string | null,
): ImportProblem[] {
  if (filter !== 'open' || held == null) return shownProblems(problems, decisions, filter);
  const closed = closedRows(problems, decisions);

  return problems.filter((problem) => problem.id === held || stillOpen(problem, decisions, closed));
}

export type RowFate = 'create' | 'update' | 'skip' | 'drop' | 'merge' | 'open';

export interface ImportPlan {
  rows: ImportRow[];
  fates: ReadonlyMap<number, RowFate>;
  created: number;
  fixed: number;
  updated: number;
  skipped: number;
  dropped: number;
  open: number;
  openRows: readonly number[];
  people: number;
}

export function planOf(analysis: Analysis, decisions: Decisions, pasted = false): ImportPlan {
  const byRow = new Map<number, ImportProblem[]>();
  for (const problem of analysis.problems)
    byRow.set(problem.row, [...(byRow.get(problem.row) ?? []), problem]);
  const fates = new Map<number, RowFate>();
  const finals = new Map<number, Draft>();
  const merges: { row: number; into: number }[] = [];
  let fixed = 0;

  for (const draft of analysis.drafts) {
    const own = byRow.get(draft.row) ?? [];
    const fixes = own.map((problem) => decidedFix(problem, own, decisions));
    let next: Draft = { ...draft };
    let fate: RowFate = 'create';

    if (fixes.some((fix) => fix?.outcome === 'drop')) fate = 'drop';
    else if (fixes.some((fix) => fix?.outcome === 'skip')) fate = 'skip';
    else if (fixes.some((fix) => fix == null)) fate = 'open';
    else {
      for (const fix of fixes) if (fix?.patch != null) next = { ...next, ...fix.patch };
      if (fixes.some((fix) => fix?.outcome === 'merge')) {
        const twice = own.find((problem) => problem.kind === 'twice');
        fate = 'merge';
        merges.push({ row: draft.row, into: twice?.detail.first ?? draft.row });
      } else if (next.update != null) fate = 'update';
      if (own.length > 0) fixed += 1;
    }
    fates.set(draft.row, fate);
    finals.set(draft.row, next);
  }

  if (pasted) {
    for (const { row, into } of merges) {
      if (fates.get(into) === 'open') {
        fates.set(row, 'open');
        fixed -= 1;
      }
    }
    merges.reverse();
  }
  for (const merge of merges) {
    if (pasted && fates.get(merge.row) === 'open') continue;
    const into = finals.get(merge.into);
    const from = finals.get(merge.row);
    if (into == null || from == null) continue;
    finals.set(merge.into, {
      ...into,
      email: into.email ?? from.email,
      mobile: into.mobile ?? from.mobile,
      companions: Math.max(into.companions, from.companions),
      allergies: [...new Set([...into.allergies, ...from.allergies])],
      diet: [...new Set([...into.diet, ...from.diet])],
      note: into.note ?? from.note,
      group: into.group ?? from.group,
    });
  }

  const rows: ImportRow[] = [];
  let people = 0;
  for (const draft of analysis.drafts) {
    const fate = fates.get(draft.row);
    const last = finals.get(draft.row);
    if (last == null || (fate !== 'create' && fate !== 'update')) continue;
    rows.push(importRowOf(last));
    if (fate === 'create') people += 1 + last.companions;
  }
  const count = (fate: RowFate) => [...fates.values()].filter((one) => one === fate).length;
  const openRows = [...fates].filter(([, fate]) => fate === 'open').map(([row]) => row);

  return {
    rows,
    fates,
    created: count('create'),
    fixed,
    updated: count('update'),
    skipped: count('skip'),
    dropped: count('drop'),
    open: openRows.length,
    openRows,
    people,
  };
}

/** What Create's primary button does: create someone, only update, or nothing at all (sc-127304). */
export type ImportVerb = 'create' | 'update' | 'nothing';

export function importVerbOf(plan: Pick<ImportPlan, 'created' | 'updated' | 'open'>): ImportVerb {
  if (plan.created > 0) return 'create';
  if (plan.updated > 0) return 'update';

  return plan.open > 0 ? 'create' : 'nothing';
}

export function importRowOf(draft: Draft): ImportRow {
  const hasNeeds = draft.allergies.length > 0 || draft.diet.length > 0 || draft.note != null;

  return {
    row: draft.row,
    fullName: draft.fullName.trim(),
    email: draft.email,
    mobile: draft.mobile,
    companions: draft.companions,
    needs: hasNeeds
      ? { allergies: [...draft.allergies], diet: [...draft.diet], note: draft.note }
      : null,
    group: draft.group,
    ...(draft.update == null ? {} : { update: draft.update }),
  };
}

export function importCounts(plan: ImportPlan, kept: boolean): ImportCounts {
  return {
    fixed: plan.fixed,
    skipped: plan.skipped,
    dropped: plan.dropped,
    kept: kept ? plan.open : 0,
  };
}

export function stillRefused(plan: ImportPlan): number[] {
  return plan.rows.filter((row) => importRowProblems(row).length > 0).map((row) => row.row);
}

export type SheetRefusal = 'type' | 'size' | 'rows' | 'empty' | 'unreadable' | 'encoding';

export function fileRefusal(name: string, bytes: number): SheetRefusal | null {
  const extension = name.toLowerCase().split('.').pop() ?? '';
  if (!(IMPORT_EXTENSIONS as readonly string[]).includes(extension)) return 'type';
  if (bytes > IMPORT_BYTES_MOST) return 'size';

  return null;
}

export function sheetRefusal(sheet: ReadSheet): SheetRefusal | null {
  if (sheet.rows.length === 0) return 'empty';
  if (sheet.rows.length > IMPORT_ROWS_MOST) return 'rows';

  return null;
}
