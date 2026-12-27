import { type RefObject, useState } from 'react';
import type { TextInputInstance } from 'react-native';

import { focusChecked } from '../../components/Field.tsx';
import { type ShownErrors, afterLeave, firstRefused } from '../requiredFields/formErrorRules.ts';
import {
  FORM_ORDER,
  type FormField,
  errorsAfterPress,
  errorsAfterTyping,
} from './guestFormRules.ts';

export type FieldRefs = Readonly<Record<FormField, RefObject<TextInputInstance | null>>>;

function fieldRefs(): FieldRefs {
  return Object.fromEntries(FORM_ORDER.map((field) => [field, { current: null }])) as Record<
    FormField,
    RefObject<TextInputInstance | null>
  >;
}

/** What is marked wrong, in the form or in a companion's sheet. `now` is always every error there is; only some of them are shown. */
export function useShownErrors(start: ShownErrors) {
  const [refs] = useState(fieldRefs);
  const [shown, setShown] = useState({ errors: start, refused: true });
  const settle = (next: (was: ShownErrors) => ShownErrors) =>
    setShown((was) => {
      const errors = next(was.errors);

      return errors === was.errors ? was : { errors, refused: false };
    });

  return {
    refs,
    errors: shown.errors,
    /** Still as the refused press left them, which is when the summary is read out. */
    refused: shown.refused,
    lineOf: (field: FormField): string | null => shown.errors[field]?.line ?? null,
    typed: (now: ShownErrors) => settle((was) => errorsAfterTyping(was, now)),
    pressed: (now: ShownErrors) => settle((was) => errorsAfterPress(was, now)),
    left: (field: FormField, now: ShownErrors) => {
      const error = now[field];
      settle((was) => afterLeave(was, field, error?.kind === 'format' ? error.line : null));
    },
    refuse: (now: ShownErrors): boolean => {
      setShown({ errors: now, refused: true });
      const first = firstRefused(FORM_ORDER, now) as FormField | null;
      if (first != null) focusChecked(refs[first]);

      return first != null;
    },
  };
}

export type Marked = ReturnType<typeof useShownErrors>;
