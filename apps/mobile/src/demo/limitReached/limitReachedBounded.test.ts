import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const demo = readFileSync(join('src', 'demo', 'limitReached', 'LimitReachedScreen.tsx'), 'utf8');
const styleOf = (name: string) => {
  const start = demo.indexOf(`  ${name}: {`);

  return demo.slice(start, demo.indexOf('}', start));
};

describe('the demo refusal bounds its title as the app does (sc-100169)', () => {
  it('scrolls a long title in a box of its own and leaves the lines a floor', () => {
    expect(demo).toMatch(
      /<ScrollView\s+style=\{\[styles\.title, \{ minHeight: Math\.max\(titleLine, GLYPH_ROW\) \}\]\}/u,
    );
    expect(styleOf('title')).toMatch(/flexShrink: 1/u);
    expect(styleOf('linesBox')).toMatch(/flexShrink: 1/u);
    expect(demo).toContain('minHeight: Math.min(linesHeight, LINES_FLOOR)');
    expect(demo).toContain('const LINES_FLOOR = 140;');
  });

  it('never shrinks the title below its first line, so a side-on phone draws it whole', () => {
    expect(demo).toContain('setTitleLine(event.nativeEvent.lines[0]?.height ?? 0)');
    expect(demo).toContain('const GLYPH_ROW = 26;');
  });
});
