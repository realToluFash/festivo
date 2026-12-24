import { ApiError } from '@soirely/api-client';
import {
  type Freshness,
  NO_ANSWER_MS,
  type RequestForm,
  type RequestKind,
  answeredWithin,
} from '@soirely/domain';

/** Add request's quick words (sc-120206) as of when the form opened; null while unread, with No connection, or when the read failed. */
export type QuickWords = readonly string[] | null;

/** Read once when Add request opens: none with No connection, and none when the read fails or is not answered within NO_ANSWER_MS. */
export async function readQuickWords(
  load: () => Promise<string[]>,
  freshness: () => Freshness,
  log: (line: string) => void = (line) => console.warn(line),
  ms: number = NO_ANSWER_MS,
): Promise<QuickWords> {
  if (freshness().state === 'noConnection') return null;
  try {
    return await answeredWithin(load(), () => new Error(`timed out after ${ms / 1000} s`), ms);
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 'none';
    log(`Add request's quick words read failed: status ${status}; Floor ${freshness().state}`);

    return null;
  }
}

/** The row shows while no kind or Something for the table is chosen, so a tap never discards a seat or a dish chosen for another kind. */
export function quickWordsShown(kind: RequestKind | null, quick: QuickWords): readonly string[] {
  return quick == null || (kind != null && kind !== 'table') ? [] : quick;
}

/** A tap is choosing Something for the table and writing its words: whoever asked stays, and nothing is sent. */
export function takeQuickWord(form: RequestForm, words: string): RequestForm {
  return { ...form, kind: 'table', dish: null, words };
}

export const quickWordChosen = (form: RequestForm, words: string): boolean =>
  form.kind === 'table' && form.words === words;
