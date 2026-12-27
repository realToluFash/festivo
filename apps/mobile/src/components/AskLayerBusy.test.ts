import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = readFileSync(join('src', 'components', 'AskLayer.tsx'), 'utf8');
const text = readFileSync(join('src', 'components', 'Text.tsx'), 'utf8');

describe('an ask’s busy words wrap beside the turning mark (sc-213754)', () => {
  it('keeps the mark and the words together no wider than the dialog’s content', () => {
    expect(source).toMatch(
      /style=\{styles\.busy\}[^>]*>\s*<TurningMark side=\{BUSY_MARK\} \/>\s*<Text\b/u,
    );
    expect(source).toMatch(/\n {2}busy: \{[^}]*\bmaxWidth: '100%',[^}]*\}/u);
  });

  it('leaves the words to give way for the mark', () => {
    expect(text).toMatch(/\bbase: \{ flexShrink: 1,/u);
  });
});
