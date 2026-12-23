import {
  type FileRead,
  type NamedSheet,
  type ReadAsk,
  readText,
  sheetOf,
} from './guestImportFile.ts';

const scope = globalThis as unknown as Pick<Worker, 'onmessage' | 'postMessage'>;

async function readWorkbook(bytes: ArrayBuffer): Promise<FileRead> {
  const xlsx = await import('xlsx');
  const book = xlsx.read(new Uint8Array(bytes), {
    type: 'array',
    cellFormula: false,
    cellHTML: false,
    cellText: true,
    dense: true,
  });
  const sheets: NamedSheet[] = book.SheetNames.map((name) => {
    const sheet = book.Sheets[name];
    const ref = sheet?.['!ref'];
    if (sheet == null || ref == null) return { name, sheet: { headings: [], rows: [] } };
    const matrix = xlsx.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: true,
    });

    return { name, sheet: sheetOf(matrix, xlsx.utils.decode_range(ref).s.r + 1) };
  });

  return { kind: 'read', sheets };
}

scope.onmessage = (event: MessageEvent<ReadAsk>) => {
  const { name, bytes } = event.data;
  const extension = name.toLowerCase().split('.').pop() ?? '';
  const reading =
    extension === 'csv' || extension === 'tsv'
      ? Promise.resolve(readText(name, new Uint8Array(bytes)))
      : readWorkbook(bytes);

  reading.then(
    (read) => scope.postMessage(read),
    () => scope.postMessage({ kind: 'refused', why: 'unreadable' } satisfies FileRead),
  );
};
