import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

describe('a counting Messages row heard under TalkBack, in the app (sc-172032)', () => {
  it('labels the row with the second CountedRow keeps, not the one on screen', () => {
    expect(page).toMatch(/heardLine = line,/);
    expect(page).toMatch(/accessibilityLabel=\{\[title, heardLine, when, tag\?\.word\]/);
  });

  it('hands CountedRow the row itself, so it can ask whether focus is on it', () => {
    expect(page).toMatch(/<Row\s+ref=\{ref\}/);
    expect(page).toMatch(
      /\{\(counting, heard, ref\) => \(\s*<MessageListRow\s+eventId=\{event\.id\}\s+\{\.\.\.\{[^}]*\.\.\.shownAt\(counting, heard\),\s*ref,/,
    );
  });

  it('keeps the row quiet at 5 only while its conversation is the one open beside the list', () => {
    expect(page).toContain("beside={selected && open?.kind === 'message'}");
  });
});
