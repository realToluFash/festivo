import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'demo', 'guestList', file), 'utf8');

describe('an iPad turned on the guest list keeps its place (sc-190518)', () => {
  const frame = read('GuestListFrame.tsx');
  const table = read('GuestListTable.tsx');

  it('draws both ways up through the one frame, and only a phone without it', () => {
    expect(frame).toContain('if (phone) return page;');
    expect(frame.match(/return page;/gu)).toHaveLength(1);
    expect(frame.match(/<Landscape\b/gu)).toHaveLength(1);
    expect(frame).toMatch(/uprightTop=\{\s*landscape \? undefined : </u);
  });

  it('measures the table’s rows, so the one under the pinned names is brought back', () => {
    expect(table).toMatch(/useTurnKeepsRow\(\s*list,\s*placing,\s*y,\s*upright,/u);
    expect(table).toContain('CellRendererComponent={TurnedCell}');
  });

  it('ends the holds that were running, so two never pull the table to different rows', () => {
    const turn = read('useTurnKeepsRow.tsx');

    expect(table).toMatch(/upright,\s*starts\.letsGo,/u);
    expect(turn).toContain('const starting = letGo.current();');
    expect(turn).toContain('placing.returning.letsGo() ?? starting ?? held.current ?? was;');
  });
});
