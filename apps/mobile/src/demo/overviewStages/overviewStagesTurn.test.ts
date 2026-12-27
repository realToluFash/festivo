import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const frame = readFileSync(join('src', 'demo', 'overviewStages', 'StageFrame.tsx'), 'utf8');

describe('an iPad turned on the Event overview keeps its place (sc-190512)', () => {
  it('draws both ways up through the one frame, and only a phone without it', () => {
    expect(frame).toContain('if (phone) return page;');
    expect(frame.match(/return page;/gu)).toHaveLength(1);
    expect(frame.match(/<Landscape\b/gu)).toHaveLength(1);
    expect(frame).toMatch(/uprightTop=\{\s*landscape \? undefined : </u);
  });
});
