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

  it('gives fitWordsAt the widest piece scaled and at the start, and the size a title or a label draws at scaled (sc-140670)', () => {
    expect(title).toMatch(
      /const atStart = belowScale\s+\? words\.map\(\(word\) => measured\[`at\|\$\{start\}\|\$\{word\}`\]\)/u,
    );
    expect(title).toMatch(/const scaledAt = look\.titleStart \? start : size \* fontScale;/u);
    expect(title).toMatch(
      /\{ scaled: Math\.max\(\.\.\.widths\), atStart: Math\.max\(\.\.\.atStart\) \},\s+fitsIn,/u,
    );
  });

  it('marks a Title start as its own, so a page title draws scaled as on main (sc-140670)', () => {
    const body = title.slice(title.indexOf('export function Title('));
    expect(body).toMatch(/start=\{grows \? titleSize\(size, fontScale\) : size\}\s+titleStart\s/u);
  });

  it('fits the pieces on Android in the whole pixels its text layout gives them', () => {
    expect(title).toMatch(
      /const fitsIn = Platform\.OS === 'android' \? wholePixelRoom\(proven, PixelRatio\.get\(\)\) : proven;/u,
    );
  });

  it('narrows the room to the lines a drawn text cut a word in, and WholeWords reads its lines back', () => {
    expect(title).toMatch(
      /const proven = cut\?\.key === seenKey \? Math\.min\(slot, cut\.width\) : slot;/u,
    );
    expect(title).toMatch(/const width = cutRoom\(lines\);/u);
    const body = title.slice(title.indexOf('export function WholeWords('));
    expect(body).toMatch(/words\.lines\(event\.nativeEvent\.lines\);/u);
  });
});

describe('whole words stepped down on Android at a scale above 100% (sc-131078)', () => {
  it('hands the caller one drawing, its line height the one that drawing takes', () => {
    expect(title).toMatch(
      /const draw = wholeWordsDrawing\(Platform\.OS, fontScale, size, drawn, scaledAt, look\.line\);/u,
    );
    expect(title).toMatch(/\s+draw,\n/u);
    expect(title).toMatch(/lineHeight: draw\.lineHeight,/u);
  });

  it('draws WholeWords with that drawing: its size, its scaling and its line height, over any caller style', () => {
    const body = title.slice(title.indexOf('export function WholeWords('));
    expect(body).toMatch(/const \{ lineHeight, \.\.\.draw \} = words\.draw;/u);
    expect(body).toMatch(
      /\{\.\.\.draw\}\s+lineAsDrawn\s+style=\{\[rest\.style, \{ lineHeight \},/u,
    );
    expect(body.slice(0, body.indexOf('</Text>'))).not.toMatch(/\ssize=\{/u);
  });
});
