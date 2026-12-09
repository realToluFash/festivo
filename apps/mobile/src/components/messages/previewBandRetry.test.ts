import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const preview = read('WriteItOnce.tsx');

describe('one Try again on a preview failed offline (sc-124562)', () => {
  it('reads the offline the band draws', () => {
    expect(page).toMatch(/<OfflineBand\s+stale=\{offline\}/);
  });

  it('gives the alert no Try again while the band is up, on New message, an edit and a follow-up', () => {
    const gated = page.match(/onRetry=\{\s*offline\s*==\s*null\s*\?\s*\w+\s*:\s*null\s*\}/g);
    expect(gated).toHaveLength(3);
    expect(preview).toMatch(/onRetry\s*==\s*null\s*\?\s*undefined/);
  });

  it('fills the preview in again when the band goes', () => {
    const band = page.match(/const (\w+)\s*=\s*offline\s*!=\s*null;/);
    expect(band).not.toBeNull();
    const effect = page.slice(page.indexOf(`const ${band![1]}`));
    expect(effect.slice(0, effect.indexOf('}, ['))).toMatch(
      new RegExp(`!${band![1]}\\b[\\s\\S]*previewBandGone\\(`),
    );
  });
});
