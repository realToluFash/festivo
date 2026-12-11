import {
  ApiError,
  type GuestCondition,
  type AudienceBook,
  type PickableGuest,
  type SavedAudience,
  type ShownCondition,
} from '@soirely/api-client';

import { foldedName, groupNameLength, sameGroup } from './guestGroups.ts';

/** Who gets it (sc-3942, sc-3957): All guests, chosen guests, or conditions picked from a quick pick, a saved audience or Guests who…, on the web and the app alike. */
export type Quick = 'coming' | 'notReplied';
export type Picked = Quick | 'notInvited' | 'who' | `saved:${string}`;

export type Who =
  | { kind: 'all' }
  | { kind: 'chosen'; ids: readonly string[] }
  | { kind: 'conditions'; conditions: readonly GuestCondition[]; pick: Picked };

export const QUICKS: readonly Quick[] = ['coming', 'notReplied'];

export type Addable = GuestCondition['type'];

/** Add a condition's menu, in the drawing's order. */
export const ADDABLE: readonly Addable[] = [
  'replied',
  'notReplied',
  'coming',
  'notComing',
  'notSure',
  'inGroup',
  'invited',
  'notInvited',
  'hasEmail',
  'hasMobile',
];

export const AUDIENCE_NAME_MAXIMUM = 60;
export const AUDIENCES_MOST = 20;

export function conditionKey(condition: GuestCondition): string {
  return condition.type === 'inGroup' ? `inGroup:${condition.groupId ?? ''}` : condition.type;
}

export function asCondition(shown: ShownCondition): GuestCondition {
  return shown.type === 'inGroup'
    ? { type: 'inGroup', groupId: shown.groupId }
    : { type: shown.type };
}

function sameConditions(a: readonly GuestCondition[], b: readonly GuestCondition[]): boolean {
  const keys = new Set(a.map(conditionKey));

  return a.length === b.length && b.every((one) => keys.has(conditionKey(one)));
}

export function savedOf(
  saved: readonly SavedAudience[],
  pick: Picked | null,
): SavedAudience | null {
  return pick?.startsWith('saved:') === true
    ? (saved.find((one) => `saved:${one.id}` === pick) ?? null)
    : null;
}

/** The message's own copy differs from the quick pick or saved audience it was picked from: this message only. */
export function changedFrom(who: Who, saved: readonly SavedAudience[]): boolean {
  if (who.kind !== 'conditions' || who.pick === 'who') return false;

  const from =
    who.pick === 'coming' || who.pick === 'notReplied' || who.pick === 'notInvited'
      ? [{ type: who.pick }]
      : savedOf(saved, who.pick)?.conditions.map(asCondition);

  return from != null && !sameConditions(from, who.conditions);
}

export type NameProblem = 'nameBlank' | 'nameLong' | 'nameTaken' | 'audiencesFull';

/** A group name's rules (sc-3775): required, at most 60, no other saved audience's name, case and accents aside; then 20 when saving a new one. */
export function audienceNameProblem(
  saved: readonly SavedAudience[],
  name: string,
  renaming: string | null = null,
): NameProblem | null {
  if (name.trim() === '') return 'nameBlank';
  if (groupNameLength(name) > AUDIENCE_NAME_MAXIMUM) return 'nameLong';
  if (sameGroup(saved, name, renaming) != null) return 'nameTaken';
  if (renaming == null && saved.length >= AUDIENCES_MOST) return 'audiencesFull';

  return null;
}

const NAME_CODES: Record<string, NameProblem> = {
  audience_name_required: 'nameBlank',
  audience_name_too_long: 'nameLong',
  audience_name_taken: 'nameTaken',
  audiences_full: 'audiencesFull',
};

export function nameProblemOf(error: unknown): NameProblem | null {
  if (!(error instanceof ApiError)) return null;

  const code = [error.code, ...(error.problem.violations ?? []).map((one) => one.code)].find(
    (one) => one in NAME_CODES,
  );

  return code == null ? null : (NAME_CODES[code] ?? null);
}

export type AudienceRefusal =
  { kind: 'noCondition' } | { kind: 'deleted'; group: string } | { kind: 'nobody' };

/** Why Guests who… can't be sent: no condition, a deleted group's, or nobody matching when last counted. */
export function audienceRefusal(
  who: Who,
  deletedGroups: readonly string[],
  count: number | null,
): AudienceRefusal | null {
  if (who.kind !== 'conditions') return null;
  if (who.conditions.length === 0) return { kind: 'noCondition' };

  const gone = deletedGroups[0];
  if (gone != null) return { kind: 'deleted', group: gone };

  return count === 0 ? { kind: 'nobody' } : null;
}

/** The API's 422 for Guests who…: none added, or nobody matching as it goes. */
export function audienceRefusalOf(error: unknown): AudienceRefusal | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null;

  const codes = (error.problem.violations ?? []).map((one) => one.code);

  if (codes.includes('conditions_required')) return { kind: 'noCondition' };
  if (codes.includes('nobody_matches')) return { kind: 'nobody' };

  return null;
}

/** Find a guest, as sc-3772's search: any part of the name, case and accents aside; the address too only with guests.manage (sc-3773). */
export function matching(
  guests: readonly PickableGuest[],
  typed: string,
  addresses: boolean,
): PickableGuest[] {
  const sought = foldedName(typed);

  if (sought === '') return [...guests];

  return guests.filter(
    (guest) =>
      foldedName(guest.name).includes(sought) ||
      (addresses && guest.email != null && guest.email.toLowerCase().includes(sought)),
  );
}

export type Groups = ReadonlyMap<string, { name: string; deleted: boolean }>;

/** Conditions as one string, for a count asked again only when they change. */
export function conditionsKey(conditions: readonly GuestCondition[]): string {
  return conditions.map(conditionKey).join('|');
}

export function conditionsOfKey(key: string): GuestCondition[] {
  return key
    .split('|')
    .map((one) =>
      one.startsWith('inGroup:')
        ? { type: 'inGroup', groupId: one.slice('inGroup:'.length) || null }
        : ({ type: one } as GuestCondition),
    );
}

/** Each group a condition may name: the live ones from the book, and a deleted one by the name the API reads back. */
export function groupsOf(book: AudienceBook | null, read: readonly ShownCondition[]): Groups {
  const groups = new Map<string, { name: string; deleted: boolean }>();
  const shown = [...(book?.audiences ?? []).flatMap((one) => one.conditions), ...read];

  for (const one of shown)
    if (one.type === 'inGroup' && one.groupId != null && one.group != null)
      groups.set(one.groupId, one.group);
  for (const one of book?.groups ?? []) groups.set(one.id, { name: one.name, deleted: false });

  return groups;
}

export function deletedGroups(who: Who, groups: Groups): string[] {
  if (who.kind !== 'conditions') return [];

  return who.conditions.flatMap((one) => {
    const group = one.type === 'inGroup' && one.groupId != null ? groups.get(one.groupId) : null;

    return group?.deleted === true ? [group.name] : [];
  });
}

/** Each condition's word and its line under Add a condition, as eventMessages keys. */
export const CONDITION_WORDS: Record<
  Exclude<Addable, 'inGroup'>,
  { word: string; line: string }
> = {
  replied: { word: 'hasReplied', line: 'hasRepliedLine' },
  notReplied: { word: 'hasntReplied', line: 'hasntRepliedLine' },
  coming: { word: 'isComing', line: 'isComingLine' },
  notComing: { word: 'isntComing', line: 'isntComingLine' },
  notSure: { word: 'notSureYet', line: 'notSureYetLine' },
  invited: { word: 'invited', line: 'invitedLine' },
  notInvited: { word: 'notYetInvited', line: 'notYetInvitedLine' },
  hasEmail: { word: 'hasEmail', line: 'hasEmailLine' },
  hasMobile: { word: 'hasMobile', line: 'hasMobileLine' },
};
