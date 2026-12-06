/** Leave's and Remove's opener (sc-120407): resting, checking what the person leads on its own row, or answered, its Ask open whole with the list or with the failure. */
export type LeadsCheck<Answer> =
  { state: 'idle' } | { state: 'checking' } | { state: 'answered'; answer: Answer };

/** The first tap checks; a second while it checks, or with the Ask open, opens nothing more. */
export function tapped<Answer>(now: LeadsCheck<Answer>): LeadsCheck<Answer> {
  return now.state === 'idle' ? { state: 'checking' } : now;
}

/** Only a check still running is answered: one left behind opens nothing. */
export function answered<Answer>(now: LeadsCheck<Answer>, answer: Answer): LeadsCheck<Answer> {
  return now.state === 'checking' ? { state: 'answered', answer } : now;
}

/** Gone elsewhere while it checks, or the Ask answered and closed. */
export function rested<Answer>(): LeadsCheck<Answer> {
  return { state: 'idle' };
}

/** Try again is the first tap again: the failed Ask closes and the opener checks on its own row. */
export function triedAgain<Answer>(now: LeadsCheck<Answer>): LeadsCheck<Answer> {
  return now.state === 'answered' ? { state: 'checking' } : now;
}
