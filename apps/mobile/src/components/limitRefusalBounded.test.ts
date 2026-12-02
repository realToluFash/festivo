import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (name: string) => readFileSync(join('src', 'components', name), 'utf8');
const refusal = source('LimitRefusal.tsx');
const layers = source('FormLayers.tsx');
const styleOf = (file: string, name: string) => {
  const start = file.indexOf(`  ${name}: {`);

  return file.slice(start, file.indexOf('}', start));
};

describe('a long plan-limit refusal keeps its title and Not now in view (sc-100169)', () => {
  it('opens over a focused screen without the layer scrolling its whole body', () => {
    expect(refusal).toMatch(/<SheetLayer[^>]*\bscrolls=\{false\}/u);
    expect(layers).toMatch(/\{scrolls \? \(\s*<ScrollView[\s\S]*?\) : \(\s*children\s*\)\}/u);
  });

  it('keeps the layer on a phone clear of the side insets, as the modal sheet is', () => {
    expect(layers).toContain('[styles.layerPhone, { left: insets.left, right: insets.right }]');
    expect(styleOf(layers, 'layerPhone')).not.toMatch(/\b(left|right): 0/u);
  });

  it('bounds the title in a scroll of its own, and leaves the lines a floor', () => {
    expect(refusal).toMatch(
      /<ScrollView\s+style=\{\[styles\.title, \{ minHeight: Math\.max\(titleLine, GLYPH_ROW\) \}\]\}/u,
    );
    expect(styleOf(refusal, 'title')).toMatch(/flexShrink: 1/u);
    expect(styleOf(refusal, 'linesBox')).toMatch(/flexShrink: 1/u);
    expect(refusal).toContain('minHeight: Math.min(linesHeight, LINES_FLOOR)');
  });

  it('never shrinks the title below its first line, so a side-on phone draws it whole', () => {
    expect(refusal).toContain('setTitleLine(event.nativeEvent.lines[0]?.height ?? 0)');
    expect(refusal).toMatch(/const GLYPH_ROW = 26;/u);
  });
});
