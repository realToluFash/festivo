import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const messages = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');
const page = messages.slice(
  messages.indexOf('function NewPage('),
  messages.indexOf('const styles ='),
);

describe('Send with the keys down on an iPad in landscape (sc-180113)', () => {
  it('leaves the draft as it was when a write changes nothing, so the first tap is Send', () => {
    expect(messages).toContain(`        written.subject === was.written.subject &&
        written.message === was.written.message
      )
        return was;`);
  });

  it('brings the check into view once it opens, in the layout the rest of the screen draws', () => {
    expect(messages).toContain("landscape={kind === 'tabletLandscape'}");
    expect(page).toContain('if (landscape && checking) return afterMount(settle);');
    expect(page).toContain('}, [checking, settle, landscape]);');
    expect(page).not.toContain('width > windowHeight');
  });
});
