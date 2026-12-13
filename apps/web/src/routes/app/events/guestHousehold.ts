import type { Guest } from '@soirely/api-client';

export type HouseholdRefusal = 'household' | 'places' | `remove-${number}`;

/** The Chief case (sc-5223): a household on Coming whose named guest is Not coming. */
export function comingWithout(guest: Guest): boolean {
  return guest.invitedAsHousehold === true && guest.reply === 'coming' && guest.coming === false;
}

/** A change on Edit that would leave the Chief case untrue: the switch off, no places, or no place left on Coming. Every other change works as sc-3779 says. */
export function householdRefused(
  guest: Guest,
  next: { household: boolean; companions: readonly { id: string | null }[] },
): boolean {
  if (!comingWithout(guest)) return false;
  if (!next.household || next.companions.length === 0) return true;

  return !next.companions.some(
    (place) =>
      place.id == null || guest.companions.find((one) => one.id === place.id)?.state === 'coming',
  );
}

/** Where the API's 422 puts its refusal (sc-5223): the switch, or the places. */
export function householdRefusalOf(
  violations: readonly { propertyPath?: string; message?: string }[],
): { at: 'household' | 'places'; message: string } | null {
  const one = violations.find(
    (each) => each.propertyPath === 'invitedAsHousehold' || each.propertyPath === 'companions',
  );

  if (one == null || one.message == null) return null;

  return {
    at: one.propertyPath === 'invitedAsHousehold' ? 'household' : 'places',
    message: one.message,
  };
}
