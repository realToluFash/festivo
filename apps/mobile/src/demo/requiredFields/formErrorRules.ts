import { type InContent, type InScroll, offsetShowingFoot } from '../../kit/keyboard.ts';
import { atAccessibilitySizes } from '../../layout/textSize.ts';
import type { Check } from './requiredFieldsRules.ts';

/** sc-190501: why a field shows its inline error, which decides what clears it. */
export type FieldErrorKind = 'required' | 'format' | 'server';

export interface ShownError {
  kind: FieldErrorKind;
  line: string;
}

export type ShownErrors = Readonly<Partial<Record<string, ShownError>>>;

/** A required error clears once the value passes the presence rule; a server error on the first change; a format error waits for leaving the field or a submit. */
export function afterChange(errors: ShownErrors, key: string, present: boolean): ShownErrors {
  const error = errors[key];
  if (error == null) return errors;
  const clears = error.kind === 'server' || (error.kind === 'required' && present);

  return clears ? without(errors, key) : errors;
}

/** Leaving a field rechecks its format only: `formatLine` is what the format check says of the value now, null when it passes or the field is empty. */
export function afterLeave(
  errors: ShownErrors,
  key: string,
  formatLine: string | null,
): ShownErrors {
  const error = errors[key];
  if (error != null && error.kind !== 'format') return errors;
  if (formatLine != null) return { ...errors, [key]: { kind: 'format', line: formatLine } };

  return error == null ? errors : without(errors, key);
}

/** The first key, in the order the form shows its fields, that has an error. */
export function firstRefused(order: readonly string[], errors: ShownErrors): string | null {
  return order.find((key) => errors[key] != null) ?? null;
}

/** What the form shows now, split as the summary counts it: required errors are missing, the others are refused for another reason (sc-190500). */
export function shownCheck(
  order: readonly string[],
  errors: ShownErrors,
  labelOf: (key: string) => string,
): Check {
  const shown = order.filter((key) => errors[key] != null);

  return {
    missing: shown.filter((key) => errors[key]?.kind === 'required').map(labelOf),
    others: shown.filter((key) => errors[key]?.kind !== 'required').map(labelOf),
  };
}

/** A server refusal is about the value that was sent, so one changed while the request was out is not marked with it (sc-190501). */
export function refusalStands(sent: string, now: string): boolean {
  return sent.trim() === now.trim();
}

/** A server refusal moves focus to its field unless the host moved it while the request was out (sc-11588). */
export function serverTakesFocus(focusedAtSend: string | null, focusedNow: string | null): boolean {
  return focusedNow == null || focusedNow === focusedAtSend;
}

function without(errors: ShownErrors, key: string): ShownErrors {
  const rest = { ...errors };
  delete rest[key];

  return rest;
}

/** Where a refusal scrolls to, `field.offset` being where the form sat as it was pressed: nowhere when the whole field shows there, to the summary and the field where both fit, else to the field, and to its foot where it is taller than the sight, so its box and error show (sc-190501). */
export function offsetShowingRefused(field: InScroll, summary: InContent | null): number | null {
  const alone = offsetShowingFoot(field);
  if (alone == null || summary == null) return alone;
  const height = field.contentY + field.height - summary.contentY;

  return height <= field.shown
    ? offsetShowingFoot({ ...field, contentY: summary.contentY, height })
    : alone;
}

/** At accessibility text sizes a footer pinned over the keys leaves no room for the field being typed in, so it goes to the form's end while they are up. */
export function footInForm(keysUp: boolean, fontScale: number): boolean {
  return keysUp && atAccessibilitySizes(fontScale);
}
