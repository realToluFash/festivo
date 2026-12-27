import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const seating = readFileSync(join('src', 'components', 'seating', 'EventSeating.tsx'), 'utf8');
const tablet = readFileSync(join('src', 'components', 'seating', 'SeatingTablet.tsx'), 'utf8');

describe('The tablet’s panel after a move or Cancel (sc-145124, qa2’s #155323)', () => {
  it('sends every pick, and the end of one, through afterPick', () => {
    expect(seating).toContain(
      'const setPicked = (id: string | null) => setPick((was) => afterPick(was, id));',
    );
  });

  it('changes the panel anywhere else only for a tap on its tabs', () => {
    expect(seating).toContain('onTab={(next) => setPick((was) => ({ ...was, panel: next }))}');
    expect(seating.match(/\bsetPick\(/gu)).toHaveLength(2);
  });

  it('draws the panel on the tab kept beside the pick', () => {
    expect(seating).toContain('tab={panel}');
    expect(tablet).toMatch(
      /on=\{tab\}\s+onPick=\{\(next\) => \{\s+if \(arrange\.choose\(null\)\) onTab\(next\);/u,
    );
  });
});
