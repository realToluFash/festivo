/** The countries.yaml rows marked `sold: false` (sc-158854): no organisation is founded in or moved to one, and the founding offer is not shown there. */
export const NOT_SOLD: readonly string[] = [
  'AF',
  'AQ',
  'BQ',
  'BY',
  'CD',
  'CF',
  'CU',
  'CW',
  'HT',
  'IQ',
  'IR',
  'KP',
  'LY',
  'ML',
  'MM',
  'NI',
  'RU',
  'SD',
  'SO',
  'SS',
  'SX',
  'SY',
  'VE',
  'YE',
  'ZW',
];

function codeOf(country: string | null | undefined): string {
  return (country ?? '').trim().toUpperCase();
}

export function isNotSold(country: string | null | undefined): boolean {
  return NOT_SOLD.includes(codeOf(country));
}

/** An organisation's settings refuse a move only: one already there keeps its country and saves. */
export function refusedMove(
  saved: string | null | undefined,
  picked: string | null | undefined,
): boolean {
  return codeOf(saved) !== codeOf(picked) && isNotSold(picked);
}
