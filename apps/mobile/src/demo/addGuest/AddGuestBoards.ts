import { STATE_KEYS, startOf, stateHref } from './guestFormStates.ts';

export interface AddGuestBoard {
  title: string;
  what: string;
  href: string;
}

export const ADD_GUEST_BOARDS: readonly AddGuestBoard[] = STATE_KEYS.map((state) => {
  const { title, what, boards } = startOf(state);
  const drawn =
    boards.length === 0 ? '' : ` (board${boards.length === 1 ? '' : 's'} ${boards.join(', ')})`;

  return { title, what: `${what}${drawn}`, href: stateHref(state) };
});
