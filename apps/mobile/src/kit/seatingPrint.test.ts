import { ApiError } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { openingPaper, printRefusal, printedFile } from './seatingPrint.ts';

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
