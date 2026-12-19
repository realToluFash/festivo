import { describe, expect, it } from 'vitest';

import { actionBox, cellBoxes, consequenceCell, labelBox, type CellLine } from './textActionBox.ts';

type Box = Record<string, unknown>;

const flat = (styles: readonly (Box | false | null)[]): Box =>
  Object.assign({}, ...styles.filter(Boolean));

// React Native multiplies a Text's lineHeight by the font scale; a label with none grows with its size.
function height(wraps: boolean, busy: boolean, fontScale: number) {
  const box = flat(actionBox(wraps, busy));
  const label = flat([labelBox(wraps)]);
  const line =
    typeof label.lineHeight === 'number' ? label.lineHeight * fontScale : 15 * 1.2 * fontScale;
  const padding = typeof box.paddingVertical === 'number' ? box.paddingVertical * 2 : 0;

  return Math.max(Number(box.minHeight), padding + line);
}

describe('a text action keeps its height while it checks (sc-120407)', () => {
  it.each([1, 1.24, 1.7, 2])('at font scale %s', (fontScale) => {
    expect(height(false, true, fontScale)).toBe(height(false, false, fontScale));
    expect(height(true, true, fontScale)).toBe(height(true, false, fontScale));
  });

  it('adds only the gap for the turning mark', () => {
    const { gap: busyGap, ...busy } = flat(actionBox(false, true));
    const { gap: restGap, ...rest } = flat(actionBox(false, false));

    expect(busy).toEqual(rest);
    expect(busyGap).toBeGreaterThan(Number(restGap));
  });
});

// A layer's height is its lines at the consequence's line height; the cell is as tall as the layers it stacks.
function cellHeight(lines: readonly CellLine[], linesOf: (words: string) => number) {
  const shared = flat([cellBoxes.shared]);
  const layer = flat([cellBoxes.layer]);
  const over = flat([cellBoxes.layer, cellBoxes.over]);
  const overlays =
    shared.flexDirection === 'row' &&
    shared.alignItems === 'flex-start' &&
    layer.width === '100%' &&
    layer.flexShrink === 0 &&
    over.marginLeft === '-100%';
  const heights = lines.map(({ words }) => linesOf(words) * 14 * 1.45);

  return lines.length > 1 && !overlays ? Number.NaN : Math.max(...heights);
}

describe('a text action keeps its consequence line while it checks (sc-120407)', () => {
  const consequence = 'You stop leading this group; its events go to the next lead.';
  const checking = 'Checking what you lead…';
  const linesOf = (words: string) => Math.ceil(words.length / 20);

  it('lays the consequence, unseen, under the checking line', () => {
    expect(consequenceCell(consequence, checking)).toEqual([
      { words: consequence, seen: false },
      { words: checking, seen: true },
    ]);
    expect(consequenceCell(consequence, null)).toEqual([{ words: consequence, seen: true }]);
  });

  it('is as tall while it checks as at rest', () => {
    expect(cellHeight(consequenceCell(consequence, checking), linesOf)).toBe(
      cellHeight(consequenceCell(consequence, null), linesOf),
    );
  });

  it('hides the unseen line from sight and lays the seen one over it', () => {
    expect(flat([cellBoxes.unseen]).opacity).toBe(0);
    expect(flat([cellBoxes.layer, cellBoxes.over]).marginLeft).toBe('-100%');
  });
});
