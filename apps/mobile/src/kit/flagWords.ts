import type { ServiceFlags } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** A guest's flags as service words them, on the floor and at the kitchen: allergens, their other allergy, diets, their other diet, an empty other left out. */
export function flagWords(t: TFunction, flags: ServiceFlags): string[] {
  return [
    ...flags.allergens.map((code) => t(`guestNeeds.allergen.${code}`)),
    ...(flags.allergenOther == null || flags.allergenOther === '' ? [] : [flags.allergenOther]),
    ...flags.diet.map((code) => t(`guestNeeds.dietName.${code}`)),
    ...(flags.dietOther == null || flags.dietOther === '' ? [] : [flags.dietOther]),
  ];
}
