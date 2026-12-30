export type FloorFileKind = 'JPEG' | 'PNG' | 'HEIC' | 'PDF';

/** What the panel holds a floor plan to before it is sent, as FloorPlanFile in services/api holds it again. */
export const FLOOR_FILE_BYTES = 10_485_760;
export const FLOOR_FILE_EDGE = 1000;

export const FLOOR_FILE_TYPES: Readonly<Record<FloorFileKind, string>> = {
  JPEG: 'image/jpeg',
  PNG: 'image/png',
  HEIC: 'image/heic',
  PDF: 'application/pdf',
};

/** What the file input offers: HEIC by its extensions too, as a browser that cannot draw it may not know its type. */
export const FLOOR_FILE_ACCEPT = 'image/jpeg,image/png,image/heic,image/heif,.heic,.heif,.pdf';

export interface PickedFile {
  file: File;
  kind: FloorFileKind | null;
  size: { width: number; height: number } | null;
  pages: number | null;
}

export type FileRefusal = 'type' | 'heavy' | 'small' | 'pages';

const HEAD_BYTES = 1_048_576;

const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

function kindOf(head: Uint8Array): FloorFileKind | null {
  const text = latin(head.subarray(0, 12));

  if (text.startsWith('%PDF-')) return 'PDF';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'JPEG';
  if (head[0] === 0x89 && text.startsWith('PNG\r\n', 1)) return 'PNG';
  return /^ftyp(?:hei[cmsx]|hev[cmsx]|mif1|msf1)$/u.test(text.slice(4)) ? 'HEIC' : null;
}

/** The frame header names the size, after any number of other segments (ITU-T T.81, B.2.2). */
function jpegSize(view: DataView) {
  let at = 2;

  while (at + 9 < view.byteLength) {
    const marker = view.getUint8(at + 1);

    if (view.getUint8(at) !== 0xff) return null;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

/** A HEIC lists the size of each tile and of the whole picture (`ispe`, ISO/IEC 23008-12): the largest is the picture's. */
function heicSize(head: Uint8Array, view: DataView) {
  const text = latin(head);
  let largest: { width: number; height: number } | null = null;

  for (let at = text.indexOf('ispe'); at !== -1; at = text.indexOf('ispe', at + 4)) {
    if (at + 16 > view.byteLength) break;
    const width = view.getUint32(at + 8);
    const height = view.getUint32(at + 12);

    if (largest == null || width * height > largest.width * largest.height)
      largest = { width, height };
  }
  return largest;
}

function sizeOf(kind: FloorFileKind, head: Uint8Array) {
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);

  if (kind === 'JPEG') return jpegSize(view);
  if (kind === 'HEIC') return heicSize(head, view);
  return kind === 'PNG' && view.byteLength >= 24
    ? { width: view.getUint32(16), height: view.getUint32(20) }
    : null;
}

/** Opened as far as it goes: a stream followed by a line break still opens, and a damaged one opens to nothing. */
async function opened(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const inflate = new DecompressionStream('deflate');
  const writer = inflate.writable.getWriter();
  const reader = inflate.readable.getReader();
  let text = '';

  writer.write(bytes).catch(() => undefined);
  writer.close().catch(() => undefined);
  try {
    for (let next = await reader.read(); !next.done; next = await reader.read())
      text += latin(next.value);
  } catch {
    return text;
  }
  return text;
}

const isPage = (body: string) => /\/Type\s*\/Page(?![A-Za-z])/u.test(body);

const lastReference = (text: string, key: string) =>
  [...text.matchAll(new RegExp(`/${key}\\s+(\\d{1,10})\\s+\\d{1,5}\\s+R\\b`, 'gu'))].at(-1)?.[1];

/** What an object stream holds: pairs of a number and an offset, then the objects from `/First` on (ISO 32000-1, 7.5.7). */
function packedIn(dictionary: string, text: string): [number, string][] {
  const first = Number(/\/First\s+(\d{1,10})/u.exec(dictionary)?.[1] ?? Number.NaN);

  if (Number.isNaN(first)) return [];
  const pairs = [...text.slice(0, first).matchAll(/(\d{1,10})\s+(\d{1,10})/gu)];

  return pairs.map((pair, index) => {
    const next = pairs[index + 1];

    return [
      Number(pair[1]),
      text.slice(first + Number(pair[2]), next == null ? undefined : first + Number(next[2])),
    ];
  });
}

/** An edited file keeps the old copy of what changed and appends the new (ISO 32000-1, 7.5.6): only what the last catalogue still leads to is a page. */
function pagesInTree(objects: ReadonlyMap<number, string>, root: number): number {
  const waiting = [Number(lastReference(objects.get(root) ?? '', 'Pages') ?? Number.NaN)];
  const seen = new Set<number>();
  let pages = 0;

  for (let number = waiting.pop(); number != null; number = waiting.pop()) {
    const body = objects.get(number);

    if (body == null || seen.has(number)) continue;
    seen.add(number);
    if (isPage(body)) {
      pages += 1;
      continue;
    }
    const kids = /\/Kids\s*\[([^\]]*)\]/u.exec(body)?.[1] ?? '';

    for (const kid of kids.matchAll(/(\d{1,10})\s+\d{1,5}\s+R\b/gu)) waiting.push(Number(kid[1]));
  }
  return pages;
}

/** Counted from the page tree as PdfPages in services/api counts it: 0 for an encrypted file, or one with no page to find. */
async function pagesOf(bytes: Uint8Array<ArrayBuffer>): Promise<number> {
  const text = latin(bytes);
  if (/\/Encrypt\b/u.test(text)) return 0;
  const objects = new Map<number, string>();
  let root: string | undefined;
  let at = 0;

  for (;;) {
    const start = text.indexOf('stream', at);
    const head = text.slice(at, start === -1 ? undefined : start);

    root = lastReference(head, 'Root') ?? root;
    for (const one of head.matchAll(/(\d{1,10})\s+\d{1,5}\s+obj\b(.*?)(?:endobj|$)/gsu))
      objects.set(Number(one[1]), one[2] ?? '');

    const end = start === -1 ? -1 : text.indexOf('endstream', start);
    if (end === -1) break;

    const dictionary = head.slice(Math.max(0, head.lastIndexOf('obj')));

    if (/\/Type\s*\/ObjStm\b/u.test(dictionary)) {
      const from =
        start + 6 + (/^[\r\n]*/u.exec(text.slice(start + 6, start + 10))?.[0] ?? '').length;
      const held = await opened(bytes.slice(from, end));

      for (const [number, body] of packedIn(dictionary, held)) objects.set(number, body);
    }
    at = end + 9;
  }

  const inTree = root == null ? 0 : pagesInTree(objects, Number(root));
  return inTree === 0 ? [...objects.values()].filter(isPage).length : inTree;
}

export async function readFloorFile(file: File): Promise<PickedFile> {
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  const kind = kindOf(head);

  if (kind !== 'PDF')
    return { file, kind, size: kind == null ? null : sizeOf(kind, head), pages: null };
  return {
    file,
    kind,
    size: null,
    pages:
      file.size > FLOOR_FILE_BYTES ? null : await pagesOf(new Uint8Array(await file.arrayBuffer())),
  };
}

export function refusalOfFile(picked: PickedFile): FileRefusal | null {
  if (picked.kind == null || picked.pages === 0) return 'type';
  if (picked.file.size > FLOOR_FILE_BYTES) return 'heavy';
  if (picked.pages != null && picked.pages > 1) return 'pages';
  return picked.size != null && Math.max(picked.size.width, picked.size.height) < FLOOR_FILE_EDGE
    ? 'small'
    : null;
}

/** Puts the file where the server signed it to go, telling how much of it has gone; fetch does not tell. */
export function putFile(
  upload: { url: string; contentType: string },
  file: File,
  onProgress: (part: number) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = () => reject(new Error('The floor plan did not upload.'));

    request.open('PUT', upload.url);
    request.setRequestHeader('Content-Type', upload.contentType);
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(event.loaded / event.total);
    });
    request.addEventListener('load', () =>
      request.status >= 200 && request.status < 300 ? resolve() : fail(),
    );
    request.addEventListener('error', fail);
    request.addEventListener('abort', fail);
    signal.addEventListener('abort', () => request.abort(), { once: true });
    if (signal.aborted) fail();
    else request.send(file);
  });
}
