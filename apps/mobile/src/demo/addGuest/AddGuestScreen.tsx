import { Adding } from '../addingGuests/AddingGuestsScreen.tsx';
import { type AddingStart, STARTS as LISTS } from '../addingGuests/addingGuestsStates.ts';
import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { BEFORE, KELECHI } from './guestFormSample.ts';
import { type FormStart, type StateKey, startOf } from './guestFormStates.ts';

const AT_KELECHI = { at: KELECHI.fullName, opened: [KELECHI.fullName] };

function listOf({ added, left }: FormStart): AddingStart {
  if (added === 'listed') return { ...LISTS.top, listStart: AT_KELECHI };

  return added == null && left == null ? LISTS.form : LISTS.top;
}

/** /demo/add-guest: the guest list before Kelechi Nwosu, with Add guest open on one of its states. */
export function AddGuestScreen({ state, language }: { state: StateKey; language: Language }) {
  const form = startOf(state);

  return <Adding start={listOf(form)} form={form} before={BEFORE} language={language} />;
}
