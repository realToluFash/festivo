export type HouseholdRefusal = 'household' | 'places' | `remove-${number}`;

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
