import type { ServiceFlags } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** A guest's flags as service words them, on the floor and at the kitchen: each allergen as an allergy, their other allergy as one flag with what it is, diets, their other diet, an empty other left out. */
export function flagWords(t: TFunction, flags: ServiceFlags): string[] {
  const other =
    flags.allergenOther == null || flags.allergenOther === '' ? null : flags.allergenOther;

  return [
    ...flags.allergens
      .filter((code) => code !== 'other' || other == null)
      .map((code) => t(`guestNeeds.allergyName.${code}`)),
    ...(other == null ? [] : [t('guestNeeds.otherAllergyOf', { what: other })]),
    ...flags.diet.map((code) => t(`guestNeeds.dietName.${code}`)),
    ...(flags.dietOther == null || flags.dietOther === '' ? [] : [flags.dietOther]),
  ];
}
