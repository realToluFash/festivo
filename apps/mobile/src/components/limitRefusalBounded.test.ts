import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (name: string) => readFileSync(join('src', 'components', name), 'utf8');
const refusal = source('LimitRefusal.tsx');
const layers = source('FormLayers.tsx');
const ask = source('AskOwner.tsx');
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

  it('is the dialog card on a tablet, as the demo and the sheet draw it, not a layer as wide as the form (sc-3930)', () => {
    expect(refusal).toMatch(/<SheetLayer[^>]*\bdialog\b/u);
    expect(styleOf(layers, 'layerDialog')).toMatch(/width: DIALOG_WIDTH/u);
    expect(styleOf(layers, 'layerDialog')).toMatch(/borderRadius: tokens\.radiusCardPhone/u);
    expect(layers).toContain('styles.scrimDialog');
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

  it('lets Not now and Ask an owner grow with their labels, so neither is cut at the largest text', () => {
    expect(refusal).toMatch(/<Pill\s+label=\{refusal\.back\}[^/]*?\bgrows\b/u);
    expect(ask).toMatch(/<Pill\s+label=\{t\('limitReached\.askOwner'\)\}[^/]*?\bgrows\b/u);
  });
});
