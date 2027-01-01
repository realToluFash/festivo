/** The 18+ check on staff (sc-206778), as sc-206793 settles the words; the app demo's staffAgeWords.ts says the same. */
export const ADULT = {
  confirm: 'I confirm that I am 18 or older',
  blank: 'Confirm that you are 18 or older to continue.',
  guidance: 'Only add and invite staff aged 18 or older.',
} as const;

export const ADULT_ID = 'adult-confirm';
