import type { KeptServiceTap } from '@soirely/api-client';

/** What each kept tap acts on: its tray, its plate, its item as `plate.item`, and its kind, so a step's line can say it is still waiting. */
export function keptSubjects(kept: readonly KeptServiceTap[]): Set<string | undefined> {
  return new Set(
    kept.flatMap((tap) => [
      tap.path.split('/')[2],
      tap.path.split('/')[4],
      (tap.body as { plateId?: string }).plateId,
      itemOf(tap),
      tap.kind,
    ]),
  );
}

function itemOf(tap: KeptServiceTap): string | undefined {
  const { plateId, item } = tap.body as { plateId?: string; item?: string };

  return plateId == null || item == null ? undefined : `${plateId}.${item}`;
}

/** An Undo for a step, and whether the step was kept with no connection; `seen` once the kept tap has been seen waiting. */
export interface UndoKept {
  subject: string;
  kept: boolean;
  seen?: boolean;
}

/** A kept step's Undo ends once its tap has left the queue, sent, refused or dropped, as the demo's reconnect ends it (sc-1361). */
export function undoLasts<U extends UndoKept>(
  undo: U | null,
  waiting: ReadonlySet<string | undefined>,
): U | null {
  if (undo == null || !undo.kept) return undo;
  const still = waiting.has(undo.subject);
  if (still && undo.seen !== true) return { ...undo, seen: true };
  if (!still && undo.seen === true) return null;

  return undo;
}
