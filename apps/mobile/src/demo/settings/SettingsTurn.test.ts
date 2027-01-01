import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'demo', 'settings', file), 'utf8');

describe('a tablet turned on a Settings page keeps what is open on it (sc-201723)', () => {
  const page = read('SummaryPage.tsx');
  const frame = read('Frame.tsx');

  it('draws both ways up through the one frame', () => {
    expect(page).toMatch(/if \(!phone\)\s*return \(\s*<Landscape\b/u);
    expect(page.match(/<Landscape\b/gu)).toHaveLength(1);
    expect(page).toContain('uprightTop={landscape ? undefined : <PortraitTop />}');
  });

  it('puts the upright top in the sidebar’s place, so the page beside it does not move', () => {
    expect(frame).toMatch(/\{uprightTop \?\?\s*sidebar \?\?/u);
  });

  it('holds the page’s sections in the same keyed place under either title', () => {
    expect(
      page.match(
        /<TitleCap\.Provider key="blocks" value=\{cap\}>\s*<View style=\{styles\.blocks\}>\{children\}<\/View>/gu,
      ),
    ).toHaveLength(2);
  });
});
