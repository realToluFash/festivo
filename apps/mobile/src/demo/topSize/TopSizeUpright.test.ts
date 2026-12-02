import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const upright = readFileSync(join('src', 'demo', 'topSize', 'TopSizeUpright.tsx'), 'utf8');
const listTop = readFileSync(join('src', 'components', 'ListTop.tsx'), 'utf8');

const tabsAt = (source: string) => / {2}tabsAt: \{[\s\S]*?\n {2}\},/u.exec(source)?.[0] ?? '';

describe('the upright iPad row in the demo, below AX1, as main draws it (sc-107444)', () => {
  it('pins the tabs with the same tabsAt as ListTop’s PortraitRow', () => {
    expect(tabsAt(upright)).toMatch(/top: 7 - tokens\.spaceMd,/u);
    expect(tabsAt(upright)).toBe(tabsAt(listTop));
  });

  it('puts the capsule inside tabsAt below AX1 and in flow only from AX1', () => {
    expect(upright).toMatch(
      /atAccessibilitySizes\(scale\) \? \(\s+<StandInCapsule [^>]*\/>\s+\) : \(\s+<View style=\{styles\.tabsAt\} pointerEvents="box-none">\s+<StandInCapsule [^>]*\/>\s+<\/View>\s+\)/u,
    );
    expect(upright.match(/<StandInCapsule /gu)).toHaveLength(2);
  });
});
