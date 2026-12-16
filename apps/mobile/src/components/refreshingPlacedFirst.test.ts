import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const besideBack = readFileSync(join('src', 'components', 'BesideBack.tsx'), 'utf8');
const screen = readFileSync(join('src', 'components', 'EventScreen.tsx'), 'utf8');
const givingWay = besideBack.slice(besideBack.indexOf('function GivingWay('));

describe('Refreshing… on Guests opened with its list kept (sc-57731)', () => {
  it('is placed only once Back’s row has measured it', () => {
    expect(givingWay).toMatch(/const measured = statusMeasured\(row\);/u);
    expect(givingWay).toMatch(/if \(measured\) onPlaced\(fits\);/u);
    expect(givingWay).toMatch(/useEffect\(\(\) => \(\) => onPlaced\(null\), \[onPlaced\]\);/u);
  });

  it('is drawn under the heading only once it is known not to fit beside Back, so Paste does not move under a press', () => {
    expect(screen).toMatch(/useState<boolean \| null>\(null\)/u);
    expect(screen).toMatch(
      /besideBackRow === 'givingWay' && refreshingBesideBack !== false\s+\? null\s+: refreshing/u,
    );
    expect(screen).toMatch(/area === 'overview' && refreshingBesideBack === false/u);
  });
});
