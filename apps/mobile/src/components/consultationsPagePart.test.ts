import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', file), 'utf8');
const screen = read('EnquiryScreen.tsx');

describe('Consultations is a part of the enquiry’s page (sc-31228)', () => {
  it('is drawn with PagePart, as Assigned to above it is', () => {
    const source = read('EnquiryConsultations.tsx');
    const part = source.slice(
      source.indexOf('export function ConsultationsPart('),
      source.indexOf('export function ErasedConsultations('),
    );
    expect(part).toMatch(/<PagePart\s+wide=\{wide\}/u);
    expect(screen).toMatch(/<ConsultationsPart\s+wide=\{wide\}/u);
  });
});
