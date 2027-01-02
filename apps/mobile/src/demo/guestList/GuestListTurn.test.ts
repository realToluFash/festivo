import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'demo', 'guestList', file), 'utf8');

describe('an iPad turned on the guest list keeps its place (sc-190518)', () => {
  const frame = read('GuestListFrame.tsx');
  const table = read('GuestListTable.tsx');
  const rows = read('GuestListGrown.tsx');
  const shared = read('useTabletList.ts');

  it('draws both ways up through the one frame, and only a phone without it', () => {
    expect(frame).toMatch(/if \(phone\)\s*return \(\s*<>\s*\{page\}\s*\{rootBack\}\s*<\/>\s*\);/u);
    expect(frame.match(/\{page\}/gu)).toHaveLength(2);
    expect(frame.match(/<Landscape\b/gu)).toHaveLength(1);
    expect(frame).toMatch(/uprightTop=\{\s*landscape \? undefined : </u);
  });

  it('measures the rows of either form, so the one under what stays is brought back', () => {
    expect(shared).toMatch(/useTurnKeepsRow\(\s*list,\s*placing,\s*y,\s*upright,\s*scale,/u);
    expect(table).toContain('CellRendererComponent={TurnedCell}');
    expect(rows).toContain('CellRendererComponent={Cell}');
  });

  it('ends the holds that were running, so two never pull the table to different rows', () => {
    const turn = read('useTurnKeepsRow.tsx');

    expect(shared).toMatch(/scale,\s*starts\.letsGo,?\s*\)/u);
    expect(turn).toContain('const starting = letGo.current();');
    expect(turn).toContain('placing.returning.letsGo() ?? starting ?? held.current ?? was;');
  });
});
