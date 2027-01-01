import { type RefObject, useState } from 'react';
import type { TextInputInstance, ViewInstance } from 'react-native';

import { focusChecked } from '../../components/Field.tsx';
import { type ShownErrors, afterLeave, firstRefused } from '../requiredFields/formErrorRules.ts';
import {
  FORM_CARDS,
  FORM_ORDER,
  type FormCardName,
  type FormField,
  errorsAfterPress,
  errorsAfterTyping,
} from './guestFormRules.ts';

type Refs<Name extends string, View> = Readonly<Record<Name, RefObject<View | null>>>;

function refsOf<Name extends string, View>(names: readonly Name[]): Refs<Name, View> {
  return Object.fromEntries(names.map((name) => [name, { current: null }])) as Record<
    Name,
    RefObject<View | null>
  >;
}

function firstOf(errors: ShownErrors): { first: FormField } | null {
  const first = firstRefused(FORM_ORDER, errors) as FormField | null;

  return first == null ? null : { first };
}

/** What is marked wrong, in the form or in a companion's sheet. `now` is always every error there is; only some of them are shown. */
export function useShownErrors(start: ShownErrors) {
  const [refs] = useState(() => refsOf<FormField, TextInputInstance>(FORM_ORDER));
  const [blocks] = useState(() => refsOf<FormField, ViewInstance>(FORM_ORDER));
  const [cards] = useState(() => refsOf<FormCardName, ViewInstance>(FORM_CARDS));
  const [shown, setShown] = useState({ errors: start, refused: true });
  const [pressed, setPressed] = useState(() => firstOf(start));
  const settle = (next: (was: ShownErrors) => ShownErrors) =>
    setShown((was) => {
      const errors = next(was.errors);

      return errors === was.errors ? was : { errors, refused: false };
    });

  return {
    refs,
    /** Each field with its reason. */
    blocks,
    cards,
    /** What the last refused press goes to. */
    refusedAt: pressed,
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
      const at = firstOf(now);
      setPressed(at);
      if (at != null) focusChecked(refs[at.first]);

      return at != null;
    },
  };
}

export type Marked = ReturnType<typeof useShownErrors>;
