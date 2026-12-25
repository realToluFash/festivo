import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');
const row = read('SeatingSectionRow.tsx');
const panel = read('SeatingArrangePanel.tsx');
const demo = read('../../demo/seating/SeatingPanel.tsx');

describe('a section’s row at large text (sc-209767)', () => {
  it('is one component for the product and the demo', () => {
    for (const drawn of [panel, demo])
      expect(drawn.match(/<SeatingSectionRow\b/gu)).toHaveLength(2);
  });

  it('breaks the name and the counts at their hyphens and never cuts either short', () => {
    expect(row).toContain('title: breakableName(name),');
    expect(row).toContain('line: breakableName(line),');
    expect(row).not.toContain('numberOfLines');
  });

  it('places Edit by the widest word of both, and keeps its target at 48', () => {
    expect(row).toContain('editBeside({ row, word: Math.max(nameWord, lineWord), edit: label })');
    expect(row).toContain('hit={tokens.sizeHitPhonePrimary}');
  });
});
