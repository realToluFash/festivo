import { type RefObject, useState } from 'react';
import type { TextInputInstance, ViewInstance } from 'react-native';

import { focusChecked } from '../../components/Field.tsx';
import { type NeedsField } from '../guests/GuestNeeds.ts';
import { useNeedsRefs } from '../guests/GuestNeedsParts.tsx';
import type { Refusal } from '../requiredFields/RequiredParts.tsx';
import {
  type ShownErrors,
  afterChange,
  afterLeave,
  firstRefused,
} from '../requiredFields/formErrorRules.ts';
import { FORM_ORDER, type FormField } from './addGuestRules.ts';

type InputRef = RefObject<TextInputInstance | null>;

function ownRefs(): Record<Exclude<FormField, NeedsField>, InputRef> {
  return {
    name: { current: null },
    greetAs: { current: null },
    email: { current: null },
    number: { current: null },
  };
}

/** The shared form errors (sc-190501) for the form and for a companion's sheet: what shows, what clears it, and where a refused save goes. */
export function useRefusals(start: ShownErrors) {
  const [errors, setErrors] = useState<ShownErrors>(start);
  const [attempt, setAttempt] = useState(Object.keys(start).length > 0 ? 1 : 0);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const refs = useNeedsRefs();
  const [own] = useState(ownRefs);
  const [summary] = useState<RefObject<ViewInstance | null>>(() => ({ current: null }));
  const [views] = useState(() => new Map<FormField, ViewInstance>());
  const [keepers] = useState(
    () =>
      Object.fromEntries(
        FORM_ORDER.map((field) => [
          field,
          (view: ViewInstance | null) => {
            if (view == null) views.delete(field);
            else views.set(field, view);
          },
        ]),
      ) as Record<FormField, (view: ViewInstance | null) => void>,
  );
  const inputs = { ...own, ...refs };

  return {
    errors,
    attempt,
    refusal,
    summary,
    inputs,
    refs,
    lineOf: (field: FormField) => errors[field]?.line ?? null,
    shown: (field: FormField) => keepers[field],
    inputOf: (field: FormField): InputRef => inputs[field],
    changed: (field: FormField, value: string) =>
      setErrors((now) => afterChange(now, field, value.trim() !== '')),
    left: (field: FormField, problems: ShownErrors) => {
      const problem = problems[field];
      const line = problem == null || problem.kind === 'required' ? null : problem.line;
      setErrors((now) => afterLeave(now, field, line));
    },
    /** A need unticked takes its own error with it. */
    dropped: (fields: readonly NeedsField[]) =>
      setErrors((now) =>
        Object.fromEntries(
          Object.entries(now).filter(([field]) => !fields.includes(field as NeedsField)),
        ),
      ),
    /** Shows what the save refuses and goes to the first of them; true when it refused. */
    refuse: (problems: ShownErrors): boolean => {
      setErrors(problems);
      const first = firstRefused(FORM_ORDER, problems) as FormField | null;
      if (first == null) return false;
      setAttempt((now) => now + 1);
      focusChecked(inputs[first]);
      setRefusal({
        shown: { current: views.get(first) ?? null },
        keep: summary,
        settled: () => {},
      });
      return true;
    },
  };
}

export type Refusals = ReturnType<typeof useRefusals>;
