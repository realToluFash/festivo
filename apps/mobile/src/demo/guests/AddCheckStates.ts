/** sc-190497: Add guest when the answer to Add guest never arrived, held on the form until the check answers. */
export const ADD_CHECK_STATES = [
  'addChecking',
  'addUnconfirmed',
  'addUnconfirmedNoResend',
  'addCheckRefused',
  'addCheckRefusedSame',
] as const;

/** sc-190497: the check found the add saved, back on Guests with the guest listed once. */
export const ADD_CONFIRMED_STATES = ['addConfirmed', 'addConfirmedSame'] as const;

export type AddCheckState = (typeof ADD_CHECK_STATES)[number];
export type AddConfirmedState = (typeof ADD_CONFIRMED_STATES)[number];
