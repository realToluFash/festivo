import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const window = readFileSync(join('src', 'components', 'CreateWalkWindow.tsx'), 'utf8');
const steps = window
  .slice(window.indexOf('const steps = ['), window.indexOf('const behind = '))
  .replace(/\/\/[^\n]*/gu, '');

describe('the live Create step is mounted before the leaving one (sc-149666)', () => {
  it('lists the live step first and does not reorder by step', () => {
    expect(steps).toMatch(/const steps = \[walk, leaving\]/u);
    expect(steps).not.toMatch(/\.sort\(/u);
  });

  it('keeps one style on the live step from its turn through its settling', () => {
    expect(steps).toMatch(
      /live\s+\?\s+\[styles\.step, \{ opacity: move, transform: \[\{ translateX: slide\(dir \* shift, 0\) \}\] \}\]/u,
    );
    expect(steps).not.toMatch(/leaving == null/u);
  });
});
