import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const panel = readFileSync(join('src', 'components', 'seating', 'SeatingArrangePanel.tsx'), 'utf8');
const tablet = readFileSync(join('src', 'components', 'seating', 'SeatingTablet.tsx'), 'utf8');
const form = panel.slice(panel.indexOf('function SectionForm('));

describe('Add a section (sc-180559)', () => {
  it('sends Return through the same submission as Add section, only while adding', () => {
    expect(form).toContain('onSubmitEditing={editing == null ? addSection : undefined}');
    expect(form).toContain('onPress={addSection}');
  });

  it('adds once while an add is under way', () => {
    expect(form).toMatch(/if \(off \|\| adding\.current\) return;/u);
    expect(form).toMatch(/\.finally\(\(\) => \{\s+adding\.current = false;/u);
  });

  it('adds nothing on leaving the field while adding', () => {
    expect(form).toContain('if (off || editing == null || name.trim() === editing.name) return;');
  });
});

describe('closing Add a section on Android (sc-202772)', () => {
  it('records Close from SectionForm before the Arrange panel returns', () => {
    const sectionForm = panel.match(/<SectionForm\b[\s\S]*?\/>/u)?.[0];
    expect(sectionForm).toMatch(/onClose=\{\(\) => \{\s+sectionClosed\.current = true;\s+\}\}/u);
  });

  it('returns screen reader focus to the opener after the room and keyboard settle', () => {
    expect(tablet).toContain(
      "restoreSectionOpenerFocus={Platform.OS === 'android' && kind === 'tabletLandscape'}",
    );
    expect(form).toMatch(/<CloseHead[\s\S]*?onClose\(\);\s*back\(\);/u);
    expect(panel).toContain("shows.kind !== 'room' || !sectionClosed.current");
    expect(panel).toMatch(/return onceKeysDownThen\([\s\S]*?takeScreenReaderFocus\(opener\)/u);
    expect(panel).toMatch(/ref=\{addSectionOpener\}\s+label=\{t\('seating.addASection'\)\}/u);
  });
});
