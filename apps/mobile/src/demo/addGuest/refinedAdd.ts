import { createContext } from 'react';

import type { SampleGuest } from '../guests/GuestsSample.ts';
import { type AddGuestState, guestOf, opensAdded, startDraft } from './addGuestRules.ts';

export interface RefinedAdd {
  state: AddGuestState;
  /** The guest already on the list as Guests opens, once their add is known to be saved. */
  listed: SampleGuest | null;
}

/** sc-190516: set by /demo/add-guest, so Guests opens its redesigned Add guest; without it Guests keeps today's. */
export const RefinedAddGuest = createContext<RefinedAdd | null>(null);

export function refinedAddOf(state: AddGuestState): RefinedAdd {
  const draft = startDraft(state);
  const phone = draft.number === '' ? null : `+44 ${draft.number}`;

  return { state, listed: opensAdded(state) ? guestOf(draft, 'added-refined', phone) : null };
}
