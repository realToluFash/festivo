import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'SecurityPage.tsx'), 'utf8');

describe('Security keeps this device alone after a step that signs the others out (sc-147757)', () => {
  it('trims the loaded list to this device before reading it again', () => {
    const trims = page.slice(page.indexOf('function othersSignedOut'));
    expect(trims).toMatch(
      /^function othersSignedOut\(\): void \{\s+setSessions\([^]*?thisDeviceAlone\(now\.value\)[^]*?readAgain\(\);\s+\}/u,
    );
  });

  it('does so after Sign out everywhere else and after Change password', () => {
    expect(page).toMatch(/done\(outcome\.words\);\s+othersSignedOut\(\);/u);
    expect(page).toMatch(
      /done\(t\('passwordCard\.done', \{ count: signedOut \}\)\);\s+othersSignedOut\(\);/u,
    );
  });
});
