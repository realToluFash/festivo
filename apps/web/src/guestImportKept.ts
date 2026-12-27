import type { Decisions, ImportColumn, PastedGuestRow, SheetRow } from '@soirely/domain';

const PREFIX = 'soirely:importKept:';
const KEPT_DAYS = 7;

/** The rows Keep for later leaves on this device, one set per event. */
export interface KeptImport {
  file: string;
  pasted?: readonly PastedGuestRow[];
  keptAt: string;
  until: string;
  created: number;
  columns: readonly ImportColumn[];
  rows: readonly SheetRow[];
  decisions: Decisions;
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function keptImport(eventId: string, now = new Date()): KeptImport | null {
  const raw = storage()?.getItem(PREFIX + eventId);
  if (raw == null) return null;
  try {
    const kept = JSON.parse(raw) as KeptImport;
    if (Date.parse(kept.until) > now.getTime() && (kept.pasted?.length ?? kept.rows.length) > 0)
      return kept;
  } catch {
    // A set that does not read is cleared below, as an expired one is.
  }
  discardKept(eventId);

  return null;
}

/** Keeping some of them again keeps the date they were first kept until. */
export function keepImport(
  eventId: string,
  kept: Omit<KeptImport, 'keptAt' | 'until'>,
  was: KeptImport | null,
  now = new Date(),
): KeptImport {
  const keptAt = was?.keptAt ?? now.toISOString();
  const until = was?.until ?? new Date(now.getTime() + KEPT_DAYS * 86_400_000).toISOString();
  const next = { ...kept, keptAt, until };
  storage()?.setItem(PREFIX + eventId, JSON.stringify(next));

  return next;
}

export function discardKept(eventId: string): void {
  storage()?.removeItem(PREFIX + eventId);
}

export function forgetImportsKept(): void {
  const store = storage();
  if (store == null) return;
  const keys = Array.from({ length: store.length }, (_, at) => store.key(at));
  for (const key of keys) if (key?.startsWith(PREFIX) === true) store.removeItem(key);
}
