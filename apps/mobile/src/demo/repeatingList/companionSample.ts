import { MOST_COMPANIONS, NO_NEEDS, type NeedsTyped } from '@soirely/domain';

import { type CompanionDraft, EMPTY_DRAFT } from '../addGuest/guestFormRules.ts';
import { type FormStart, startOf } from '../addGuest/guestFormStates.ts';
import { type ListState, countOf, draftOf } from './repeatingListRules.ts';

const needs = (part: Partial<NeedsTyped>): NeedsTyped => ({ ...NO_NEEDS, ...part });

/** Sample data only: who Nadia Bello brings. */
const COMPANIONS: readonly Omit<CompanionDraft, 'key'>[] = [
  { name: 'Kunle Bello', needs: needs({ diet: ['vegetarian'] }) },
  { name: 'Zara Bello', needs: needs({ note: 'Brings her own high chair.' }) },
  { name: '', needs: needs({ diet: ['halal'] }) },
  { name: 'Amina Bello', needs: needs({ diet: ['halal'] }) },
  { name: 'Sadiq Bello', needs: NO_NEEDS },
  { name: 'Halima Bello', needs: needs({ allergies: ['gluten'] }) },
  { name: 'Musa Bello', needs: NO_NEEDS },
  { name: 'Tola Adeniyi', needs: needs({ diet: ['vegan'] }) },
  { name: 'Femi Adeniyi', needs: NO_NEEDS },
  { name: '', needs: NO_NEEDS },
];

export function companionsOf(state: ListState): CompanionDraft[] {
  return COMPANIONS.slice(0, countOf(state, MOST_COMPANIONS)).map((one, at) => ({
    key: at + 1,
    ...one,
  }));
}

/** Add guest with a name typed and these companions, so the list opens that form's own sheet. */
export function formStart(state: ListState): FormStart {
  return {
    ...startOf('blank'),
    draft: { ...EMPTY_DRAFT, fullName: 'Nadia Bello', companions: draftOf(companionsOf(state)) },
  };
}
