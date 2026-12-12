import type { TFunction } from 'i18next';

/** Where Soirely is not released (sc-150613), as the API's OrganisationRules::NOT_RELEASED: no organisation is founded in or moved to one. */
const NOT_RELEASED: readonly string[] = ['NG'];

function codeOf(country: string | null | undefined): string {
  return (country ?? '').trim().toUpperCase();
}

export function notReleased(country: string | null | undefined): boolean {
  return NOT_RELEASED.includes(codeOf(country));
}

export function notReleasedLine(country: string | null | undefined, t: TFunction): string | null {
  return notReleased(country) ? t('forms.countryNotReleased') : null;
}

/** An organisation's settings refuse a move only: one already there keeps its country and saves. */
export function refusedMove(saved: string, picked: string, t: TFunction): string | null {
  return codeOf(saved) === codeOf(picked) ? null : notReleasedLine(picked, t);
}
