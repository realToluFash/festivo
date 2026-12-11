import type { ServiceFlags } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** On the floor a diet is worded as the meal ("Halal meal", epic 35 §5); the kitchen names the diet. */
export type DietWords = 'meal' | 'name';

/** A guest's flags as service words them, on the floor and at the kitchen: each allergen as an allergy, their other allergy as one flag with what it is, diets, their other diet, an empty other left out. */
export function flagWords(t: TFunction, flags: ServiceFlags, diet: DietWords): string[] {
  const other =
    flags.allergenOther == null || flags.allergenOther === '' ? null : flags.allergenOther;

  return [
    ...flags.allergens
      .filter((code) => code !== 'other' || other == null)
      .map((code) => t(`guestNeeds.allergyName.${code}`)),
    ...(other == null ? [] : [t('guestNeeds.otherAllergyOf', { what: other })]),
    ...flags.diet.map((code) =>
      t(diet === 'meal' ? `guestNeeds.dietMeal.${code}` : `guestNeeds.dietName.${code}`),
    ),
    ...(flags.dietOther == null || flags.dietOther === '' ? [] : [flags.dietOther]),
  ];
}
