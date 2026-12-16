import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const panel = readFileSync(join('src', 'components', 'seating', 'SeatingArrangePanel.tsx'), 'utf8');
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
