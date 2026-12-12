import { ApiError } from '@soirely/api-client';

/** The Idempotency-Key one import press sends, kept while the rows it sends stay the same. */
export interface ImportKey {
  key: string;
  sent: string;
}

export function importKeyFor(was: ImportKey | null, sent: string): ImportKey {
  return was?.sent === sent ? was : { key: crypto.randomUUID(), sent };
}

/** A created import, or one refused for good, ends its key; a lost or unsure answer keeps it for the press again. */
export function importKeyEnds(failure: unknown): boolean {
  if (failure === undefined) return true;
  return failure instanceof ApiError && (failure.status === 403 || failure.status === 422);
}
