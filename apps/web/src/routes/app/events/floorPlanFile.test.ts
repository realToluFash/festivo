import { describe, expect, it } from 'vitest';
import { File as NodeFile } from 'node:buffer';
import { deflateSync } from 'node:zlib';

import { FLOOR_FILE_BYTES, readFloorFile, refusalOfFile } from './floorPlanFile.ts';

const file = (name: string, ...parts: (string | number[] | Uint8Array)[]) =>
  // jsdom's File cannot be read; Node's reads as a browser's does.
  new NodeFile(
    parts.map((part) =>
      typeof part === 'string' ? part : (new Uint8Array(part) as Uint8Array<ArrayBuffer>),
    ),
    name,
  ) as unknown as File;
const four = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const two = (n: number) => [n >>> 8, n & 255];
const png = (w: number, h: number) =>
  file('plan.png', [0x89], 'PNG\r\n', [0x1a, 0x0a], four(13), 'IHDR', four(w), four(h));
const jpeg = (w: number, h: number) =>
  file(
    'plan.jpg',
    [0xff, 0xd8, 0xff, 0xe1, ...two(302), ...Array<number>(300).fill(0xc0)],
    [0xff, 0xc4, ...two(4), 0, 0],
    [0xff, 0xc2, ...two(11), 8, ...two(h), ...two(w), 1, 1, 0x11, 0],
  );
const ispe = (w: number, h: number) => [
  ...four(20),
  ...[...'ispe'].map((one) => one.charCodeAt(0)),
  ...four(0),
  ...four(w),
  ...four(h),
];

describe('a floor plan chosen in the panel', () => {
  it('reads an image’s pixels from its own header, whatever it is called', async () => {
    expect(await readFloorFile(png(4032, 3024))).toMatchObject({
      kind: 'PNG',
      size: { width: 4032, height: 3024 },
    });
    expect(await readFloorFile(jpeg(3024, 4032))).toMatchObject({
      kind: 'JPEG',
      size: { width: 3024, height: 4032 },
    });
  });

  it('takes a HEIC’s whole picture, not one of its tiles', async () => {
    const picked = await readFloorFile(
      file('plan.heic', four(24), 'ftypheic', four(0), ispe(512, 512), ispe(4032, 3024)),
    );

    expect(picked).toMatchObject({ kind: 'HEIC', size: { width: 4032, height: 3024 } });
    expect(refusalOfFile(picked)).toBeNull();
  });

  it('refuses an image under 1,000 px on its long edge, and takes one at it', async () => {
    expect(refusalOfFile(await readFloorFile(jpeg(999, 630)))).toBe('small');
    expect(refusalOfFile(await readFloorFile(jpeg(630, 1000)))).toBeNull();
  });

  it('refuses a type it cannot read, though it is named as one it can', async () => {
    expect(refusalOfFile(await readFloorFile(file('plan.jpg', 'PK\u0003\u0004 a document')))).toBe(
      'type',
    );
  });

  it('refuses a file over 10 MB, and takes one of 10 MB', async () => {
    const heavy = await readFloorFile(png(4000, 3000));

    expect(
      refusalOfFile({ ...heavy, file: { ...heavy.file, size: FLOOR_FILE_BYTES + 1 } as File }),
    ).toBe('heavy');
    expect(
      refusalOfFile({ ...heavy, file: { ...heavy.file, size: FLOOR_FILE_BYTES } as File }),
    ).toBeNull();
  });

  it('counts a PDF’s pages, those inside a compressed object stream included', async () => {
    const page = '<< /Type /Page /Parent 1 0 R >>';
    const packed = new Uint8Array(deflateSync(`5 0 6 ${page.length + 1} ${page} ${page}`));
    const one = await readFloorFile(
      file(
        'one.pdf',
        `%PDF-1.4\n1 0 obj << /Type /Pages /Count 1 >> endobj 2 0 obj ${page} endobj`,
      ),
    );
    const three = await readFloorFile(
      file(
        'pack.pdf',
        `%PDF-1.7\n3 0 obj ${page} endobj 4 0 obj << /Type /ObjStm /N 2 /First ${`5 0 6 ${page.length + 1} `.length} >> stream\r\n`,
        packed,
        '\nendstream endobj',
      ),
    );

    expect([one.pages, refusalOfFile(one)]).toEqual([1, null]);
    expect([three.pages, refusalOfFile(three)]).toEqual([3, 'pages']);
  });

  it('counts a one-page PDF that was edited and saved as one page', async () => {
    const saved =
      '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj ' +
      '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj ' +
      '3 0 obj << /Type /Page /Parent 2 0 R >> endobj trailer << /Root 1 0 R >>\n';
    const marked = `${saved}3 0 obj << /Type /Page /Parent 2 0 R /Annots [4 0 R] >> endobj trailer << /Root 1 0 R >>`;
    const replaced =
      `${saved}2 0 obj << /Type /Pages /Kids [5 0 R] /Count 1 >> endobj ` +
      '5 0 obj << /Type /Page /Parent 2 0 R >> endobj trailer << /Root 1 0 R >>';
    const added = replaced.replace('[5 0 R]', '[3 0 R 5 0 R]');
    const pages = async (pdf: string) => (await readFloorFile(file('plan.pdf', pdf))).pages;

    expect(await Promise.all([saved, marked, replaced, added].map(pages))).toEqual([1, 1, 1, 2]);
  });

  it('refuses an encrypted PDF as a type it cannot read', async () => {
    const picked = await readFloorFile(
      file('locked.pdf', '%PDF-1.6\n<< /Type /Page >> trailer << /Encrypt 9 0 R >>'),
    );

    expect(refusalOfFile(picked)).toBe('type');
  });
});
