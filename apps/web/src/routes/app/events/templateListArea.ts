import { ApiError } from '@soirely/api-client';

import { type NameProblem, nameProblem } from './budgetTemplates.ts';

/** Save as template's rule, unchanged; Save with the very name it has closes and changes nothing. */
export function renameCheck(name: string, current: string): NameProblem | 'unchanged' | null {
  return nameProblem(name) ?? (name.trim() === current ? 'unchanged' : null);
}

export type Refusal =
  | { kind: 'taken'; words: string }
  | { kind: 'gone' }
  | { kind: 'forbidden' }
  | { kind: 'offline' }
  | { kind: 'refused'; words: string };

/** What a rename or delete that failed after the page loaded means (sc-2016, Decided 13 Dec). A 404 is either the template or the caller's place on the event gone: the list read again tells them apart. */
export function refusalOf(error: unknown): Refusal {
  if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500)
    return { kind: 'offline' };
  const taken = error.fieldErrors().name;
  if (taken != null) return { kind: 'taken', words: taken };
  if (error.status === 404) return { kind: 'gone' };
  if (error.is('permission_required')) return { kind: 'forbidden' };

  return { kind: 'refused', words: error.problem.detail ?? error.message };
}

export type Told =
  | { kind: 'deleted'; name: string }
  | { kind: 'gone' }
  | { kind: 'forbidden' }
  | { kind: 'eventGone' };
