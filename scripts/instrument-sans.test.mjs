import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
const COPIES = [
  'apps/mobile/assets/fonts/instrument-sans',
  'apps/web/src/fonts/instrument-sans',
  'apps/guest/assets/fonts/instrument-sans',
];
const WEIGHTS = ['Regular', 'Medium', 'SemiBold', 'Bold'];
const NARROW_NO_BREAK_SPACE = 0x202f;

const tableOffsets = (font) => {
  const offsets = new Map();
  const count = font.readUInt16BE(4);
  for (let index = 0; index < count; index += 1) {
    const entry = 12 + 16 * index;
    offsets.set(font.toString('latin1', entry, entry + 4), font.readUInt32BE(entry + 8));
  }
  return offsets;
};

const glyphFor = (font, cmap, codePoint) => {
  const subtables = font.readUInt16BE(cmap + 2);
  for (let index = 0; index < subtables; index += 1) {
    const record = cmap + 4 + 8 * index;
    const subtable = cmap + font.readUInt32BE(record + 4);
    if (
      font.readUInt16BE(record) !== 3 ||
      font.readUInt16BE(record + 2) !== 1 ||
      font.readUInt16BE(subtable) !== 4
    ) {
      continue;
    }
    const segmentsTimesTwo = font.readUInt16BE(subtable + 6);
    const ends = subtable + 14;
    const starts = ends + segmentsTimesTwo + 2;
    const deltas = starts + segmentsTimesTwo;
    const rangeOffsets = deltas + segmentsTimesTwo;
    for (let segment = 0; segment < segmentsTimesTwo; segment += 2) {
      const start = font.readUInt16BE(starts + segment);
      if (codePoint > font.readUInt16BE(ends + segment) || codePoint < start) {
        continue;
      }
      const delta = font.readInt16BE(deltas + segment);
      const rangeOffset = font.readUInt16BE(rangeOffsets + segment);
      if (rangeOffset === 0) {
        return (codePoint + delta) & 0xffff;
      }
      const glyph = font.readUInt16BE(
        rangeOffsets + segment + rangeOffset + 2 * (codePoint - start),
      );
      return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
    }
  }
  return 0;
};

const advanceOf = (font, tables, glyph) => {
  const metrics = font.readUInt16BE(tables.get('hhea') + 34);
  return font.readUInt16BE(tables.get('hmtx') + 4 * Math.min(glyph, metrics - 1));
};

const unitsPerEm = (font, tables) => font.readUInt16BE(tables.get('head') + 18);

describe.each(WEIGHTS)('Instrument Sans %s', (weight) => {
  const [app, web, guest] = COPIES.map((dir) =>
    readFileSync(join(ROOT, dir, `InstrumentSans-${weight}.ttf`)),
  );

  it('is the same file in both apps and the web', () => {
    expect(app.equals(web)).toBe(true);
    expect(app.equals(guest)).toBe(true);
  });

  it('draws French thousands with its own narrow no-break space, a sixth of an em', () => {
    const tables = tableOffsets(app);
    const cmap = tables.get('cmap');
    const narrow = glyphFor(app, cmap, NARROW_NO_BREAK_SPACE);
    const space = advanceOf(app, tables, glyphFor(app, cmap, 0x20));

    expect(narrow).not.toBe(0);
    expect(narrow).not.toBe(glyphFor(app, cmap, 0xa0));
    expect(advanceOf(app, tables, narrow)).toBe(Math.round(unitsPerEm(app, tables) / 6));
    expect(advanceOf(app, tables, narrow)).toBeLessThan(space);
  });
});
