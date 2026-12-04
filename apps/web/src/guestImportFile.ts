import { type ReadSheet, type SheetRefusal, type SheetRow, fileRefusal } from '@soirely/domain';

export interface NamedSheet {
  name: string;
  sheet: ReadSheet;
}

export type FileRead =
  { kind: 'refused'; why: SheetRefusal } | { kind: 'read'; sheets: readonly NamedSheet[] };

/** What the worker is sent: the file's name and its bytes, which never leave the device. */
export interface ReadAsk {
  name: string;
  bytes: ArrayBuffer;
}

export function decodeText(bytes: Uint8Array): string | null {
  const [a, b, c] = bytes;
  try {
    if (a === 0xef && b === 0xbb && c === 0xbf)
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(3));
    if (a === 0xff && b === 0xfe)
      return new TextDecoder('utf-16le', { fatal: true }).decode(bytes.subarray(2));
    if (a === 0xfe && b === 0xff)
      return new TextDecoder('utf-16be', { fatal: true }).decode(bytes.subarray(2));

    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return windows1252(bytes);
  }
}

const UNDEFINED_IN_1252 = [0x81, 0x8d, 0x8f, 0x90, 0x9d];

/** What Excel on Windows writes for "CSV (Comma delimited)". */
function windows1252(bytes: Uint8Array): string | null {
  if (bytes.some((byte) => UNDEFINED_IN_1252.includes(byte))) return null;
  const text = new TextDecoder('windows-1252').decode(bytes);

  const control = [...text].some((char) => {
    const code = char.charCodeAt(0);

    return (code < 0x20 && !'\t\n\r'.includes(char)) || code === 0x7f;
  });

  return control ? null : text;
}

function delimiterOf(text: string, extension: string): string {
  if (extension === 'tsv') return '\t';
  const line = text.slice(0, text.search(/\r?\n|$/u)).replaceAll(/"[^"]*"/gu, '');
  const counts = [',', ';', '\t'].map((one) => [one, line.split(one).length] as const);

  return counts.reduce((best, one) => (one[1] > best[1] ? one : best))[0];
}

/** RFC 4180: quoted fields may hold the delimiter, line breaks and doubled quotes. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (quoted) {
      if (char === '"' && text[at + 1] === '"') {
        field += '"';
        at += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[at + 1] === '\n') at += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/** A sheet's cells as rows, the first with anything in it its headings; `first` is the file's number for the first of them. */
export function sheetOf(matrix: readonly (readonly unknown[])[], first = 1): ReadSheet {
  const cells = matrix.map((row) => row.map((cell) => (cell == null ? '' : String(cell).trim())));
  const filled = (row: readonly string[]) => row.some((cell) => cell !== '');
  const headingAt = cells.findIndex(filled);
  if (headingAt < 0) return { headings: [], rows: [] };
  const rows: SheetRow[] = [];

  for (let at = headingAt + 1; at < cells.length; at += 1) {
    const row = cells[at] ?? [];
    if (filled(row)) rows.push({ row: first + at, cells: row });
  }

  return { headings: cells[headingAt] ?? [], rows };
}

export function readText(name: string, bytes: Uint8Array): FileRead {
  if (bytes.includes(0)) {
    const utf16 =
      (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
    if (!utf16) return { kind: 'refused', why: 'unreadable' };
  }
  const text = decodeText(bytes);
  if (text == null) return { kind: 'refused', why: 'encoding' };
  const extension = name.toLowerCase().split('.').pop() ?? '';

  return {
    kind: 'read',
    sheets: [{ name, sheet: sheetOf(parseDelimited(text, delimiterOf(text, extension))) }],
  };
}

/** Reads the file in a worker, which Stop ends at once; refused before reading for its type or size. */
export function readImportFile(file: File, signal: AbortSignal): Promise<FileRead> {
  const refused = fileRefusal(file.name, file.size);
  if (refused != null) return Promise.resolve({ kind: 'refused', why: refused });

  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./guestImport.worker.ts', import.meta.url), {
      type: 'module',
    });
    const end = () => worker.terminate();
    signal.addEventListener('abort', () => {
      end();
      reject(new DOMException('Stopped', 'AbortError'));
    });
    worker.onmessage = (event: MessageEvent<FileRead>) => {
      end();
      resolve(event.data);
    };
    worker.onerror = () => {
      end();
      resolve({ kind: 'refused', why: 'unreadable' });
    };
    file.arrayBuffer().then(
      (bytes) => {
        if (signal.aborted) return;
        const ask: ReadAsk = { name: file.name, bytes };
        worker.postMessage(ask, [bytes]);
      },
      () => {
        end();
        resolve({ kind: 'refused', why: 'unreadable' });
      },
    );
  });
}
