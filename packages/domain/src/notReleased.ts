/** Where Soirely is not released (sc-150613), as the API's OrganisationRules::NOT_RELEASED: no organisation is founded in or moved to one. */
export const NOT_RELEASED: readonly string[] = ['NG'];

function codeOf(country: string | null | undefined): string {
  return (country ?? '').trim().toUpperCase();
}

export function isNotReleased(country: string | null | undefined): boolean {
  return NOT_RELEASED.includes(codeOf(country));
}

/** An organisation's settings refuse a move only: one already there keeps its country and saves. */
export function refusedMove(
  saved: string | null | undefined,
  picked: string | null | undefined,
): boolean {
  return codeOf(saved) !== codeOf(picked) && isNotReleased(picked);
}
