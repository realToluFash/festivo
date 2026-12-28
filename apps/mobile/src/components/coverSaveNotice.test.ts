import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const parts = readFileSync(join('src', 'components', 'EventPartEdits.tsx'), 'utf8');
const cover = parts.slice(parts.indexOf('function CoverEdit('), parts.indexOf('const styles ='));
const use = cover.slice(cover.indexOf('async function use('), cover.indexOf('const shown'));
const choose = cover.slice(
  cover.indexOf('async function choose('),
  cover.indexOf('async function use('),
);

describe('Cover in the app says a refused save in the top notice (sc-52652)', () => {
  it('hands a refused save to the shell’s notice above the preview', () => {
    expect(use).toContain('setFailed(coverSaveRefusalOf(error, t, saved != null));');
    expect(use).not.toContain('setRefused(');
    expect(cover).toMatch(/<EditShell[^>]*failed=\{failed\}/su);
  });

  it('says Use this photo only for a first photo, and Save over a saved cover (sc-203585)', () => {
    expect(cover).toContain(
      "verb={t(has && saved == null ? 'eventCover.use' : 'eventEdit.savePart')}",
    );
  });

  it('keeps only the photo’s own refusals under the preview', () => {
    expect(cover).toContain('<EventNotice tone="broken" words={refused} interrupts />');
    expect(cover).toMatch(/<CoverUpload\s+refused=\{refused\}/u);
    expect(choose).not.toContain('coverSaveRefusalOf');
  });

  it('keeps the top notice until the next save is sent (sc-53442)', () => {
    expect(cover.match(/setFailed\(null\)/gu)).toHaveLength(1);
    expect(choose).not.toContain('setFailed(');
    expect(use).toMatch(/setBusy\(true\);\s+setFailed\(null\);/u);
  });
});
