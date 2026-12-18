import type { Values } from './guests.ts';
import { type Elsewhere, type Field, FIELDS, fieldOf, recoverDraft } from './erasedRecovery.ts';

/** sc-191694: an Edit write refused 412, and what another session saved before it. */
export interface Stale {
  /** `erase` is empty when the other session erased nobody. */
  elsewhere: Elsewhere;
  /** Reads of the latest guest that fail 503 before one loads. */
  fails?: number;
  /** Another session's save before the next write, refused 412 the same way. */
  then?: Stale;
}

export type Refresh = { at: 'loading' } | { at: 'failed' };

export interface Compared {
  differs: readonly Field[];
  renamed: readonly string[];
}

/** A place erased in the latest guest that was not erased when Edit opened: sc-188765's recovery, not sc-3773's choice. */
export function erasedSince(opened: Values, latest: Values): boolean {
  const was = new Set(opened.companions.filter((one) => one.erased === true).map((one) => one.id));

  return latest.companions.some((one) => one.erased === true && !was.has(one.id));
}

/** sc-3773's comparison: each field the host changed that the latest guest holds differently, and each surviving place the host renamed that it names differently. The product's ordinary 412 (`GuestColumn.tsx` `differs`), not the both-changed rule `recoverDraft` uses for a 409. */
export function compared(draft: Values, opened: Values, latest: Values): Compared {
  const was = new Map(opened.companions.map((one) => [one.id, one.name.trim()]));
  const now = new Map(latest.companions.map((one) => [one.id, one]));

  return {
    differs: FIELDS.filter(
      (field) =>
        fieldOf(draft, field) !== fieldOf(opened, field) &&
        fieldOf(draft, field) !== fieldOf(latest, field),
    ),
    renamed: draft.companions
      .filter((one) => {
        const current = one.id == null ? undefined : now.get(one.id);
        const name = one.name.trim();

        return (
          current != null &&
          current.erased !== true &&
          name !== was.get(one.id) &&
          name !== current.name.trim()
        );
      })
      .flatMap((one) => (one.id == null ? [] : [one.id])),
  };
}

/** Nothing left to ask: the latest guest already holds every change the host made. */
export function alreadyHeld(got: Compared): boolean {
  return got.differs.length + got.renamed.length === 0;
}

/** Keep mine: the latest guest with only the host's changes on it, so nothing a colleague changed elsewhere is overwritten. */
export function keptMine(draft: Values, opened: Values, latest: Values): Values {
  return recoverDraft(draft, opened, latest).values;
}
