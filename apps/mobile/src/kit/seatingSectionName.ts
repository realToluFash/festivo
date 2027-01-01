import { SEATING_LIMITS, type SeatingPlan } from '@soirely/api-client';
import type { TFunction } from 'i18next';

/** Why a section cannot take the name typed, or null where it can; `id` is the section being renamed, null for a new one. */
export function sectionNameRefused(
  t: TFunction,
  sections: SeatingPlan['sections'],
  id: string | null,
  typed: string,
): string | null {
  const name = typed.trim();
  if (name === '') return t('seating.sectionBlank');
  if (name.length > SEATING_LIMITS.sectionNameMaximum) return t('seating.sectionLong');
  const taken = sections.some(
    (one) => one.id !== id && one.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
  );

  return taken ? t('seating.sectionTaken', { name }) : null;
}
