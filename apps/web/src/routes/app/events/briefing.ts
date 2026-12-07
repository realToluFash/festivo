import { STAFF_RULES_MAXIMUM, type StaffEntry } from '@soirely/api-client';
import {
  briefingNote,
  briefingTally,
  fitRules as fitHouseRules,
  rulesCount,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

export function fitRules(before: string, typed: string): { text: string; cut: boolean } {
  return fitHouseRules(before, typed, STAFF_RULES_MAXIMUM);
}

export function countLine(text: string, t: TFunction): { words: string; limit: boolean } | null {
  const count = rulesCount(text, STAFF_RULES_MAXIMUM);
  if (count == null) return null;
  if (count.limit)
    return { words: t('briefing.atLimit', { max: STAFF_RULES_MAXIMUM }), limit: true };

  return { words: t('briefing.count', { n: count.n, max: STAFF_RULES_MAXIMUM }), limit: false };
}

/** The note under a row's briefing; a stopped number takes a slash and a text held or waiting a clock, as the Link column draws them (sc-95657). */
export function noteOf(
  one: StaffEntry,
  t: TFunction,
  finished = false,
): { words: string; glyph: 'slash' | 'clock' | null } | null {
  const note = briefingNote(one, finished);
  if (note == null) return null;
  if (note === 'stopped') return { words: t('roster.textsStopped'), glyph: 'slash' };
  if (note === 'held') return { words: t('briefing.held'), glyph: 'clock' };
  if (note === 'waits')
    return { words: t('roster.textWaits', { time: one.linkText?.until ?? '' }), glyph: 'clock' };

  return { words: t(`briefing.${note}`), glyph: null };
}

export const tallyOf = briefingTally;
