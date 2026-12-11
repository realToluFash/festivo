import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const audience = read('ToAudience.tsx');
const part = (text: string, from: string, to: string) =>
  text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

describe('To in the app (sc-31556)', () => {
  it('reads the audience book and the counts again once the connection is back', () => {
    const reads = part(page, 'api.audienceBook(event.id)', '}, [');

    expect(page).toContain('const online = offline == null;');
    expect(page.slice(page.indexOf('api.audienceBook(event.id)'))).toMatch(
      /^[\s\S]*?\}, \[event\.id, manages, writing, online\]\);/,
    );
    expect(reads).toContain('for (const choice of TO_CHOICES)');
  });

  it('refuses Save, Rename and Delete when the audience book never loaded, never silent', () => {
    const save = part(audience, 'const save = () => {', 'const rename = () => {');
    const rename = part(audience, 'const rename = () => {', 'const remove = (');
    const remove = part(audience, 'const remove = (', 'api.deleteAudience(');

    for (const action of [save, rename]) {
      expect(action).toContain('if (offline != null || book == null || problem != null) {');
      expect(action).not.toMatch(/book == null\) return;/);
    }
    expect(remove).toContain('if (offline != null || book == null) {');
    expect(remove).toContain('notDeleted();');
  });

  it('gives Later the same refusals beside To as Send, before asking Soirely', () => {
    const later = part(page, 'const scheduleNew = (at: string) => {', 'api\n');

    expect(later).toMatch(
      /if \(follows == null && refusedTo\(written\.to\)\) \{\s*setLater\(null\);\s*return;\s*\}/,
    );
    expect(later.indexOf('refusedTo(written.to)')).toBeLessThan(later.indexOf('sendKey('));
  });
});
