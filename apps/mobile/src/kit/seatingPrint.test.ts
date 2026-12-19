import { ApiError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import {
  type PrintSteps,
  openingPaper,
  printDocument,
  printRefusal,
  printedFile,
} from './seatingPrint.ts';

describe('Paper size', () => {
  it('opens on the usual size where the organisation is based', () => {
    expect(openingPaper('US')).toBe('letter');
    expect(openingPaper('ng')).toBe('a4');
    expect(openingPaper('GB')).toBe('a4');
  });

  it('opens on A4 for a country it does not know, or none', () => {
    expect(openingPaper('ZZ')).toBe('a4');
    expect(openingPaper(null)).toBe('a4');
  });
});

describe('the file handed to the share sheet', () => {
  const fallback = { event: 'Ade’s wedding', document: 'Floor plan' };

  it('keeps the name the API gave it', () => {
    expect(
      printedFile(
        { name: 'Ade’s wedding – Table cards.pdf', type: 'application/pdf' },
        'pdf',
        fallback,
      ),
    ).toEqual({
      name: 'Ade’s wedding – Table cards.pdf',
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
    });
  });

  it('names an unnamed file after the event and the document, with an en dash', () => {
    expect(printedFile({ name: null, type: null }, 'png', fallback).name).toBe(
      'Ade’s wedding – Floor plan.png',
    );
  });

  it('hands a Floor plan image on several pages over as a .zip', () => {
    expect(printedFile({ name: null, type: 'application/zip' }, 'png', fallback)).toEqual({
      name: 'Ade’s wedding – Floor plan.zip',
      mimeType: 'application/zip',
      UTI: 'public.zip-archive',
    });
  });
});

describe('a document that could not be made', () => {
  it('says a Floor plan was too dense, and anything else as could not be made', () => {
    const dense = new ApiError({
      type: 'https://soirely.com/errors/seating_plan_too_dense',
      title: 'Too dense',
      status: 409,
    });

    expect(printRefusal(dense)).toBe('seatingPrint.tooDense');
    expect(printRefusal(new Error('down'))).toBe('seatingPrint.failed');
  });
});

describe('a document from Print (sc-5034)', () => {
  const answer = { name: null, type: 'application/pdf', bytes: new Uint8Array(new ArrayBuffer(3)) };

  function steps(over: Partial<PrintSteps> = {}) {
    const said: string[] = [];
    const all: PrintSteps = {
      make: (document, format) => {
        said.push(`make ${document} ${format}`);
        return Promise.resolve(answer);
      },
      write: (_bytes, name) => {
        said.push(`write ${name}`);
        return Promise.resolve({
          hand: () => {
            said.push('hand');
            return Promise.resolve();
          },
          discard: () => said.push('discard'),
        });
      },
      names: { event: 'Ade’s wedding', document: 'Table lists' },
      stillOpen: () => true,
      started: (document) => said.push(`started ${document}`),
      settled: () => said.push('settled'),
      close: () => said.push('close'),
      gone: () => {
        said.push('gone');
        return Promise.resolve();
      },
      ready: () => said.push('ready'),
      refused: (key) => said.push(`refused ${key}`),
      ...over,
    };

    return { said, all };
  }

  const ask = { document: 'table-lists', format: 'pdf', offline: false, preparing: null } as const;

  it('is made, closes Print, says it is ready, then opens in the share sheet once Print has gone', async () => {
    const { said, all } = steps();

    await printDocument(ask, all);

    expect(said).toEqual([
      'started table-lists',
      'make table-lists pdf',
      'write Ade’s wedding – Table lists.pdf',
      'settled',
      'close',
      'ready',
      'gone',
      'hand',
    ]);
  });

  it('is not asked for offline', async () => {
    const { said, all } = steps();

    await printDocument({ ...ask, offline: true }, all);

    expect(said).toEqual([]);
  });

  it('is not asked for while another document is being made', async () => {
    const { said, all } = steps();

    await printDocument({ ...ask, preparing: 'floor-plan' }, all);

    expect(said).toEqual([]);
  });

  it('is discarded unshared when Print was closed while it was being made', async () => {
    const { said, all } = steps({ stillOpen: () => false });

    await printDocument(ask, all);

    expect(said.slice(-2)).toEqual(['settled', 'discard']);
    expect(said).not.toContain('hand');
    expect(said).not.toContain('ready');
  });

  it('says why under its row when the server refuses it, and opens nothing', async () => {
    const { said, all } = steps({
      make: () =>
        Promise.reject(
          new ApiError({
            type: 'https://soirely.com/errors/seating_plan_too_dense',
            title: 'Too dense',
            status: 409,
          }),
        ),
    });

    await printDocument({ ...ask, document: 'floor-plan', format: 'png' }, all);

    expect(said).toEqual(['started floor-plan', 'settled', 'refused seatingPrint.tooDense']);
  });
});
