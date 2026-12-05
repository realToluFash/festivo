import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'components', 'messages', file), 'utf8');
const page = read('EventMessages.tsx');
const preview = read('WriteItOnce.tsx');
const screen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');

describe('one Try again on a preview failed offline (sc-124562)', () => {
  it('reads the offline the band draws', () => {
    expect(page).toMatch(/<OfflineBand\s+stale=\{offline\}/);
  });

  it('gives the alert no Try again while the band is up, on New message and on an edit', () => {
    const gated = page.match(/onRetry=\{\s*offline\s*==\s*null\s*\?\s*\w+\s*:\s*null\s*\}/g);
    expect(gated).toHaveLength(2);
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

  it('draws the band over both panes on an upright iPad, which then lose their top rule (#128099)', () => {
    expect(screen).toMatch(/bandInMessages\s*=\s*kind === 'tabletPortrait' && messages/);
    expect(screen).toMatch(/ownBar \|\| bandInMessages\s*\?\s*null\s*:\s*opened\.stale/);
    expect(page).toMatch(/<View style=\{styles\.bandUp\}>\s*<OfflineBand stale=\{bandHere\}/);
    expect(page).toMatch(/!landscape && bandHere == null && styles\.panesUp/);
  });
});
