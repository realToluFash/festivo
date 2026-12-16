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

describe('Add a section matches the seating demo (sc-184323)', () => {
  it('closes with an X named Close, and Cancel leaves as Close does', () => {
    expect(form).toContain("<CloseHead title={t('seating.addASection')} onClose={back} />");
    expect(panel).toContain("accessibilityLabel={t('seating.close')}");
    expect(form).toMatch(/label=\{t\('seating\.cancel'\)\}[\s\S]*?onPress=\{back\}/u);
  });

  it('starts on the least-used colour and always sends the one chosen', () => {
    expect(form).toMatch(/leastUsedColour\(\s*SECTION_COLOURS,/u);
    expect(form).toContain('api.addSeatingSection(event.id, { name: name.trim(), colour })');
  });

  it('names each colour beside its swatch with a separate selected mark', () => {
    expect(form).toContain('<RadioMark on={colour === one} />');
    expect(form).toContain('{t(`seating.colours.${one}`)}');
  });

  it('clears a refusal on leaving, so the form reopens fresh', () => {
    expect(form).toMatch(/const back = \(\) => \{\s+arrange\.clearRefusal\('section'\);/u);
  });
});
