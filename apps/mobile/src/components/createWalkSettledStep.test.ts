import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const window = readFileSync(join('src', 'components', 'CreateWalkWindow.tsx'), 'utf8');
const steps = window
  .slice(window.indexOf('const steps = [leaving, walk]'), window.indexOf('const behind = '))
  .replace(/\/\/[^\n]*/gu, '');

describe('a settled Create step is drawn without the glide (sc-149666)', () => {
  it('gives the live step styles.step alone once nothing is leaving', () => {
    expect(steps).toMatch(/live\s+\?\s+leaving == null\s+\?\s+styles\.step\s+:\s+\[/u);
  });

  it('keeps the glide on the live step only while one is leaving', () => {
    expect(steps).toMatch(
      /leaving == null\s+\?\s+styles\.step\s+:\s+\[\s+styles\.step,\s+\{ opacity: move, transform:/u,
    );
  });
});
