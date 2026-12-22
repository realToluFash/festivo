import { ApiError } from '@soirely/api-client';
import { type PrintPaper, usualPaper } from '@soirely/domain';

import type { WrittenFile } from './sharedFile.ts';

/** The documents Print offers on the app, in the demo's order (sc-4024, sc-5031, sc-5032, sc-5034). */
export const PRINT_DOCUMENTS = [
  'table-lists',
  'table-cards',
  'floor-plan',
  'who-sits-where',
] as const;
export type PrintDocument = (typeof PRINT_DOCUMENTS)[number];
export type PrintFormat = 'pdf' | 'png';

export const PRINT_FORMATS: Readonly<Record<PrintDocument, readonly PrintFormat[]>> = {
  'table-lists': ['pdf'],
  'table-cards': ['pdf'],
  'floor-plan': ['pdf', 'png'],
  'who-sits-where': ['pdf'],
};

export const PRINT_WORDS = {
  'table-lists': { name: 'seatingPrint.lists', line: 'seatingPrint.listsLine' },
  'table-cards': { name: 'seatingPrint.cards', line: 'seatingPrint.cardsLine' },
  'floor-plan': { name: 'seatingPrint.floor', line: 'seatingPrint.floorLine' },
  'who-sits-where': { name: 'seatingPrint.who', line: 'seatingPrint.whoLine' },
} as const;

/** Paper size opens on the usual size where the organisation is based, never by the phone's language (sc-127585). */
export function openingPaper(countryCode: string | null): PrintPaper {
  return usualPaper(countryCode ?? '');
}

const SHARE_TYPES = {
  pdf: { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', extension: 'pdf' },
  png: { mimeType: 'image/png', UTI: 'public.png', extension: 'png' },
  zip: { mimeType: 'application/zip', UTI: 'public.zip-archive', extension: 'zip' },
} as const;

/** What the share sheet is handed: the file as the API named and typed it, or, unnamed, "{event} – {document}" as SeatingPrintController names it; a Floor plan image on several pages arrives as a .zip (sc-124567). */
export function printedFile(
  answer: { name: string | null; type: string | null },
  asked: PrintFormat,
  fallback: { event: string; document: string },
): { name: string; mimeType: string; UTI: string } {
  const kind =
    answer.type === 'application/zip' ? 'zip' : answer.type === 'image/png' ? 'png' : asked;
  const { mimeType, UTI, extension } = SHARE_TYPES[kind];

  return {
    name: answer.name ?? `${fallback.event} – ${fallback.document}.${extension}`,
    mimeType,
    UTI,
  };
}

/** Why a document was not made, under its row: a Floor plan too dense to label, or anything else. */
export function printRefusal(error: unknown): 'seatingPrint.tooDense' | 'seatingPrint.failed' {
  return error instanceof ApiError && error.is('seating_plan_too_dense')
    ? 'seatingPrint.tooDense'
    : 'seatingPrint.failed';
}

export interface PrintAsk {
  document: PrintDocument;
  format: PrintFormat;
  offline: boolean;
  preparing: PrintDocument | null;
}

export interface PrintSteps {
  make: (
    document: PrintDocument,
    format: PrintFormat,
  ) => Promise<{ name: string | null; type: string | null; bytes: Uint8Array<ArrayBuffer> }>;
  write: (
    bytes: Uint8Array<ArrayBuffer>,
    name: string,
    type: { mimeType: string; UTI: string },
  ) => Promise<WrittenFile>;
  names: { event: string; document: string };
  stillOpen: () => boolean;
  started: (document: PrintDocument) => void;
  settled: () => void;
  close: () => void;
  gone: () => Promise<void>;
  ready: () => void;
  refused: (key: ReturnType<typeof printRefusal>) => void;
}

/** One document from Print (sc-5034): nothing offline or while another is being made; otherwise made on the server, written for the share sheet, and handed to it once Print's window has gone (iOS takes a share sheet down with a window still leaving), or discarded unshared when Print was closed while it was being made. */
export async function printDocument(ask: PrintAsk, steps: PrintSteps): Promise<void> {
  if (ask.offline || ask.preparing != null) return;
  steps.started(ask.document);
  try {
    const answer = await steps.make(ask.document, ask.format);
    const file = printedFile(answer, ask.format, steps.names);
    const written = await steps.write(answer.bytes, file.name, file);
    steps.settled();
    if (!steps.stillOpen()) {
      written.discard();
      return;
    }
    steps.close();
    steps.ready();
    await steps.gone();
    await written.hand();
  } catch (error) {
    steps.settled();
    steps.refused(printRefusal(error));
  }
}
