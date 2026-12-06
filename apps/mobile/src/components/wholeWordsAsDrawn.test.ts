import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const title = readFileSync(join('src', 'components', 'Title.tsx'), 'utf8');

function measureAtStart(): string {
  const at = title.indexOf('const measureAtStart = belowScale && (');
  if (at < 0)
    throw new Error('Title.tsx in components measures no pieces at the start on Android.');

  return title.slice(at, title.indexOf('\n  );', at));
}

describe('whole words on Android, which draws the start smaller than it says (sc-131074)', () => {
  it('measures each piece at exactly the start, unscaled, only when Android draws below the scale', () => {
    expect(title).toMatch(/const belowScale = drawsBelowScale\(Platform\.OS, fontScale\);/u);
    expect(measureAtStart()).toMatch(/<MeasuredWords\s+words=\{words\}\s+size=\{start\}\s/u);
    expect(measureAtStart()).toMatch(/\sallowFontScaling=\{false\}\s/u);
    expect(measureAtStart()).toMatch(/\[`at\|\$\{start\}\|\$\{word\}`\]: width/u);
  });

  it('draws those measurements beside the scaled ones', () => {
    expect(title).toMatch(/\{measure\}\s+\{measureAtStart\}/u);
  });

  it('gives the widest piece at the start to fitAsDrawn as atStart, and the scaled widest as drawn', () => {
    expect(title).toMatch(
      /const atStart = belowScale\s+\? words\.map\(\(word\) => measured\[`at\|\$\{start\}\|\$\{word\}`\]\)/u,
    );
    expect(title).toMatch(
      /fitAsDrawn\(size, start, Math\.max\(\.\.\.widths\), Math\.max\(\.\.\.atStart\), fitsIn\)/u,
    );
  });

  it('fits the pieces on Android in the whole pixels its text layout gives them', () => {
    expect(title).toMatch(
      /const fitsIn = Platform\.OS === 'android' \? wholePixelRoom\(slot, PixelRatio\.get\(\)\) : slot;/u,
    );
  });
});
