import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { draftRowLayout } from './draftRow.ts';

const makeLive = readFileSync(join('src', 'components', 'MakeLive.tsx'), 'utf8');

describe('a Draft’s row wraps its sentence by word at every text size (sc-185025)', () => {
  it('keeps the circle and its sentence on a row of their own, the sentence taking what is left', () => {
    for (const fontScale of [1, 1.35, 2, 3.1]) {
      const { says, line } = draftRowLayout(fontScale);
      expect(says.flexDirection).toBe('row');
      expect(line).toEqual({ flex: 1, minWidth: 0 });
    }
    expect(draftRowLayout(1).row.flexDirection).toBe('row');
    expect(draftRowLayout(1).says.flexGrow).toBe(1);
  });

  it('puts Make live under the sentence from the accessibility sizes, the circle by the first line', () => {
    expect(draftRowLayout(1.35).stacked).toBe(false);
    const largest = draftRowLayout(3.1);
    expect(largest.stacked).toBe(true);
    expect(largest.row).toMatchObject({ flexDirection: 'column', alignItems: 'stretch' });
    expect(largest.says.flexBasis).toBeUndefined();
    expect(largest.mark.alignSelf).toBe('flex-start');
  });

  it('is the layout the app’s Draft row draws, the circle and its sentence in one row', () => {
    expect(makeLive).toContain('draftRowLayout(fontScale)');
    expect(makeLive).toMatch(
      /<View style=\{box\.says\}>\s*<View style=\{box\.mark\}>\s*<GlyphMark mark=\{tokens\.marks\.notStarted\} \/>\s*<\/View>\s*<Text size=\{tokens\.typeBody\.size\} style=\{box\.line\} testID="events\.draftLine">/u,
    );
    expect(makeLive).toContain('grow={box.stacked}');
  });
});
