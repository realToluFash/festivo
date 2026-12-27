import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const source = (...path: string[]) => readFileSync(join('src', 'demo', ...path), 'utf8');

describe('the host’s 18+ line (sc-206778)', () => {
  it('stands over the first section of Make a door code', () => {
    expect(source('doorCode', 'MakeCode.tsx')).toMatch(
      /<AdultGuidance testID="door\.make\.adults" \/>\s*<View>\s*<SectionHead title=\{W\.shift\} \/>/u,
    );
  });

  it('stands over Name on Someone’s at the door, until that is refused', () => {
    expect(source('whosHere', 'WhosHereScreen.tsx')).toMatch(
      /\{!f\.refused && <AdultGuidance testID="wh\.door\.adults" \/>\}\s*<Field label=\{W\.name\}/u,
    );
  });
});
