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

/** A household that answered (sc-164526): its details read as the household, and before a reply as any guest's. */
export function answeredAsHousehold(guest: Guest): boolean {
  return (
    guest.invitedAsHousehold === true &&
    (guest.reply === 'coming' || guest.reply === 'notComing' || guest.reply === 'maybe')
  );
}

/** The named guest's own state: their toggle while the household is Coming, the household's reply otherwise. */
export function ownState(guest: Guest): Guest['reply'] {
  return guest.reply === 'coming' && guest.coming === false ? 'notComing' : guest.reply;
}

export function householdCount(guest: Guest): { coming: number; people: number } {
  return {
    coming:
      (ownState(guest) === 'coming' ? 1 : 0) +
      guest.companions.filter((one) => one.state === 'coming').length,
    people: 1 + guest.companions.length,
  };
}

/** Record a reply's ticks on a household: the named guest's own beside the companions', as they stand (sc-164526). */
export function householdTicked(
  guest: Guest,
  companions: ReadonlySet<string>,
): ReadonlySet<string> {
  return guest.invitedAsHousehold === true && guest.coming !== false
    ? new Set([guest.id, ...companions])
    : companions;
}

/** Coming with nobody in the household ticked (sc-164526): refused before anything is sent. */
export function recordRefused(answer: string, ticked: ReadonlySet<string>): boolean {
  return answer === 'coming' && ticked.size === 0;
}
