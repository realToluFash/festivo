import type { GuestCondition, PickableGuest, SavedAudience } from '@soirely/api-client';
import {
  AUDIENCE_NAME_MAXIMUM,
  AUDIENCES_MOST,
  type AudienceRefusal,
  CONDITION_WORDS,
  type Groups,
  type NameProblem,
  type Who,
  changedFrom,
  numberFormat,
  sameGroup,
  savedOf,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { type Counts, countOf } from './guestMessages.ts';

export function conditionWords(condition: GuestCondition, groups: Groups, t: TFunction): string {
  if (condition.type !== 'inGroup')
    return t(`eventMessages.${CONDITION_WORDS[condition.type].word}`);
  if (condition.groupId == null)
    return t('eventMessages.inGroup', { group: t('eventMessages.noGroup') });

  const group = groups.get(condition.groupId);

  if (group == null) return t('eventMessages.isInGroup');

  return t('eventMessages.inGroup', {
    group: group.deleted ? t('eventMessages.deletedGroup', { group: group.name }) : group.name,
  });
}

export function conditionsWords(
  conditions: readonly GuestCondition[],
  groups: Groups,
  t: TFunction,
): string {
  return conditions.map((one) => conditionWords(one, groups, t)).join(' · ');
}

export function countWords(count: number | null, t: TFunction): string {
  if (count == null) return '';

  return count === 0 ? t('eventMessages.nobodyMatches') : t('eventMessages.guests', { count });
}

const QUICK_WORD = { coming: 'eventMessages.coming', notReplied: 'eventMessages.hasntReplied' };

/** The To chip: All guests or a quick pick with its count, chosen guests by how many, a saved audience by its name, else Guests who… with its count. */
export function chipWords(
  to: Who,
  counts: Counts,
  saved: readonly SavedAudience[],
  t: TFunction,
  locale: string,
): string {
  const count = countOf(to, counts);
  const figure = (word: string) =>
    count == null ? word : `${word} · ${numberFormat(locale).format(count)}`;

  if (to.kind === 'all') return figure(t('eventMessages.allGuests'));
  if (to.kind === 'chosen')
    return count === 0 ? t('eventMessages.chooseGuests') : figure(t('eventMessages.chooseGuests'));

  const kept = !changedFrom(to, saved);

  if (kept && (to.pick === 'coming' || to.pick === 'notReplied'))
    return figure(t(QUICK_WORD[to.pick]));

  const lead = (kept ? savedOf(saved, to.pick)?.name : null) ?? t('eventMessages.guestsWho');

  return count == null ? lead : `${lead} · ${countWords(count, t)}`;
}

/** Saved audiences A to Z, case and accents aside. */
export function savedInOrder(saved: readonly SavedAudience[], locale: string): SavedAudience[] {
  const byName = new Intl.Collator(locale, { sensitivity: 'base' });

  return [...saved].sort((a, b) => byName.compare(a.name, b.name));
}

export function refusalLine(refusal: AudienceRefusal, t: TFunction): string {
  if (refusal.kind === 'deleted') return t('eventMessages.deletedSend', { group: refusal.group });

  return t(`eventMessages.${refusal.kind === 'nobody' ? 'nobodyLine' : 'noCondition'}`);
}

export function nameLine(
  problem: NameProblem,
  name: string,
  saved: readonly SavedAudience[],
  t: TFunction,
): string {
  if (problem === 'nameTaken')
    return t('eventMessages.nameTaken', { name: sameGroup(saved, name)?.name ?? name.trim() });

  return t(`eventMessages.${problem}`, {
    most: problem === 'nameLong' ? AUDIENCE_NAME_MAXIMUM : AUDIENCES_MOST,
  });
}

const FLAG_WORD = {
  no_address: 'eventMessages.noEmail',
  bouncing: 'eventMessages.addressBouncing',
  complained: 'eventMessages.complained',
  unsubscribed: 'eventMessages.unsubscribed',
} as const;

/** Why email can't tell a guest in Choose guests, in words VoiceOver reads with the name. */
export function flagWords(flag: NonNullable<PickableGuest['flag']>, t: TFunction): string {
  return t(FLAG_WORD[flag]);
}

/** A guest's row as VoiceOver reads it: the name, the address only with guests.manage, and the flag. */
export function pickableLabel(guest: PickableGuest, addresses: boolean, t: TFunction): string {
  return [
    guest.name,
    addresses ? guest.email : null,
    guest.flag == null ? null : flagWords(guest.flag, t),
  ]
    .filter(Boolean)
    .join(', ');
}
