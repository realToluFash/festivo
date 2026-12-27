import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(__dirname, file), 'utf8');
const row = read('SeatingSectionRow.tsx');
const panel = read('SeatingArrangePanel.tsx');
const tablet = read('SeatingTablet.tsx');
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

  it('opens Edit section in a scroller of its own on its side, and at the form’s top upright', () => {
    expect(tablet).toMatch(/arrange\.shows\.kind === 'sectionEdit'\s+\? 'sectionEdit'/u);
    expect(tablet).toMatch(
      /if \(panelKey !== 'sectionEdit' \|\| pinned\) return;\s+panelScroll\.current\?\.scrollTo\(\{ y: 0/u,
    );
  });

  it('brings the edited row, and a refused name, into sight', () => {
    expect(panel).toContain('section.id === arrange.backToSection ? (');
    expect(panel).toMatch(
      /<Revealed line=\{edited\} words=\{section\.name\}>\s*\{row\}\s*<\/Revealed>/u,
    );
    expect(panel).toContain('<RefusalInSight refusal={editing == null ? null : refusal}>');
  });

  it('makes room above the keys for a name edited as for one added, on an Android tablet on its side', () => {
    expect(tablet).toMatch(
      /const fitSectionAboveKeys =\s*Platform\.OS === 'android' &&\s*\(addingSection \|\| \(kind === 'tabletLandscape' && panelKey === 'sectionEdit'\)\);/u,
    );
    expect(tablet).toContain('useSeatingKeyboard(seatingFrame, fitSectionAboveKeys)');
  });
});
