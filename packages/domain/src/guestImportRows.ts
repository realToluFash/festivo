import {
  ALLERGENS,
  DIETS,
  GUEST_GROUP_NAME_MAXIMUM,
  type ImportRow,
  NEED_NOTE_MAXIMUM,
  type Violation,
} from '@soirely/api-client';

import { emailProblem } from './forms.ts';
import { COMPANIONS_MAXIMUM, GUEST_NAME_MAXIMUM, nameLength } from './guestForm.ts';
import { groupNameLength } from './guestGroups.ts';
import { needsLength } from './guestNeeds.ts';
import { phoneLengthProblem, phoneOutOfLength } from './phone.ts';

/** The most rows one import reads and sends (sc-3781). */
export const IMPORT_ROWS_MOST = 5_000;

export const IMPORT_FIELDS = [
  'fullName',
  'email',
  'mobile',
  'companions',
  'needs',
  'group',
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

/** The fields of one row the API would refuse, in the row's order: the same verdicts as its GuestImportRules, held to /guest-import-rows.json. */
export function importRowProblems(row: ImportRow): ImportField[] {
  const found = new Set<ImportField>();
  const name = row.fullName.trim();

  if (name === '' || nameLength(name) > GUEST_NAME_MAXIMUM) found.add('fullName');
  if (row.email != null && emailProblem(row.email) === 'shape') found.add('email');
  if (
    row.mobile != null &&
    (phoneLengthProblem(row.mobile.number, row.mobile.countryCode) ??
      phoneOutOfLength(row.mobile.number, row.mobile.countryCode)) != null
  )
    found.add('mobile');
  if (
    !Number.isInteger(row.companions) ||
    row.companions < 0 ||
    row.companions > COMPANIONS_MAXIMUM
  )
    found.add('companions');
  if (row.needs != null && !needsAccepted(row.needs)) found.add('needs');
  if (
    row.group != null &&
    'name' in row.group &&
    groupNameLength(row.group.name) > GUEST_GROUP_NAME_MAXIMUM
  )
    found.add('group');

  return IMPORT_FIELDS.filter((field) => found.has(field));
}

/** A refusal's field errors by the file's row number: `rows.12.email` is row 12's email, and `rows.12.listed` a guest added since the check. */
export function refusedRows(violations: readonly Violation[]): Map<number, Set<string>> {
  const rows = new Map<number, Set<string>>();

  for (const one of violations) {
    const match = /^rows\.(\d+)\.(\w+)/u.exec(one.propertyPath);

    if (match == null) continue;
    const row = Number(match[1]);
    const fields = rows.get(row) ?? new Set<string>();
    fields.add(match[2] ?? '');
    rows.set(row, fields);
  }

  return rows;
}

function needsAccepted(needs: NonNullable<ImportRow['needs']>): boolean {
  const allergens: readonly string[] = ALLERGENS;
  const diets: readonly string[] = DIETS;

  return (
    needs.allergies.every((code) => code !== 'other' && allergens.includes(code)) &&
    needs.diet.every((code) => code !== 'other' && diets.includes(code)) &&
    needsLength(needs.note ?? '') <= NEED_NOTE_MAXIMUM
  );
}
