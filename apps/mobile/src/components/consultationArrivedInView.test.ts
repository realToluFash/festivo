import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'components', 'EnquiryConsultations.tsx'), 'utf8');
const row = source.slice(
  source.indexOf('function ConsultationRow('),
  source.indexOf('</View>', source.indexOf('function ConsultationRow(')),
);

describe('a move or cancel notification opens the page at its consultation (sc-37133)', () => {
  it('scrolls the screen to the lit row and moves screen reader focus to its Tell', () => {
    expect(row).toContain('const { shown, read: tell } = useBroughtIntoViewOn(lit ? 1 : 0);');
    expect(row).toMatch(/<View\s+ref=\{shown\}\s+style=\{\[styles\.row/u);
    expect(source).toMatch(/ref=\{tell\}/u);
    expect(source).not.toContain('moveScreenReaderFocus');
  });
});
