import { addedGuest } from './GuestsModel.ts';
import type { SampleGuest } from './GuestsSample.ts';

export {
  ADD_CHECK_STATES,
  ADD_CONFIRMED_STATES,
  type AddCheckState,
  type AddConfirmedState,
} from './AddCheckStates.ts';

/** Where the submission stands: checking and resending wait for an answer, unconfirmed has none, refused is definite. */
export type SaveCheck = 'checking' | 'resending' | 'unconfirmed' | 'refused';

/** What the demo makes the check, or a resend, answer. */
export type CheckAnswer = 'added' | 'refused' | 'unknown';

export interface Submission {
  name: string;
  email: string;
  number: string;
  companions: readonly string[];
}

export const BIMPE_SENT: Submission = {
  name: 'Bimpe Adeyemi',
  email: 'bimpe.adeyemi@gmail.com',
  number: '7700 900877',
  companions: ['Tunde Adeyemi', 'Kemi Adeyemi'],
};

/** Marta Silva is already on the list: a second Marta Silva, Full name only. */
export const MARTA_SENT: Submission = {
  name: 'Marta Silva',
  email: '',
  number: '',
  companions: [],
};

export interface CheckStart {
  check: SaveCheck;
  sent: Submission;
  /** Whether the same submission can be safely sent again; without it, only Check again. */
  resends: boolean;
}

export function checkStartOf(state: string | null): CheckStart | null {
  switch (state) {
    case 'addChecking':
      return { check: 'checking', sent: BIMPE_SENT, resends: true };
    case 'addUnconfirmed':
      return { check: 'unconfirmed', sent: BIMPE_SENT, resends: true };
    case 'addUnconfirmedNoResend':
      return { check: 'unconfirmed', sent: BIMPE_SENT, resends: false };
    case 'addCheckRefused':
      return { check: 'refused', sent: BIMPE_SENT, resends: true };
    case 'addCheckRefusedSame':
      return { check: 'refused', sent: MARTA_SENT, resends: true };
    default:
      return null;
  }
}

/** The form is shown, and can be changed, only once nothing is waiting on the first submission. */
export const holds = (check: SaveCheck | null): boolean =>
  check === 'checking' || check === 'resending' || check === 'unconfirmed';

/** What Cancel asks: while the submission is held it never asks to discard, since that would say it was not saved. */
export function cancelAsk(held: boolean, changed: boolean): 'leaveHeld' | 'discard' | null {
  if (held) return 'leaveHeld';
  return changed ? 'discard' : null;
}

/** An answer decides the next step; no answer leaves it unconfirmed and never says it was not added. */
export function afterAnswer(answer: CheckAnswer): 'confirmed' | SaveCheck {
  if (answer === 'added') return 'confirmed';
  if (answer === 'refused') return 'refused';
  return 'unconfirmed';
}

/** The guest the confirmed add put on the list: the one submission, with one set of companions. */
export function confirmedGuest(sent: Submission, key: string): SampleGuest {
  return addedGuest(key, {
    name: sent.name,
    email: sent.email,
    phone: sent.number === '' ? null : `+44 ${sent.number}`,
    language: null,
    companions: sent.companions,
  });
}

/** On Guests after a confirmed add: the guest added once, beside any guest of the same name. */
export function confirmedOf(state: string | null): SampleGuest | null {
  if (state === 'addConfirmed') return confirmedGuest(BIMPE_SENT, 'added-confirmed');
  if (state === 'addConfirmedSame') return confirmedGuest(MARTA_SENT, 'added-confirmed');
  return null;
}

export function withConfirmed(
  guests: readonly SampleGuest[],
  added: SampleGuest | null,
): SampleGuest[] {
  if (added == null || guests.some((g) => g.key === added.key)) return [...guests];
  return [...guests, added].sort((a, b) => a.name.localeCompare(b.name));
}
