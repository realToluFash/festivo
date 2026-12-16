import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8');
const between = (from: string, to: string) => {
  const start = screen.indexOf(from);
  const end = screen.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return screen.slice(start, end);
};

describe('A Messages row tapped once with the keys up on an iPad opens (sc-183559)', () => {
  it('lets the first tap through the tablet list instead of spending it on the keys', () => {
    const list = between('styles.listPane', '{list}');
    expect(list).toContain('keyboardShouldPersistTaps="handled"');
  });

  it('keeps the keys up for a Cancelled row, whose text comes back focused, and lowers them for any other row', () => {
    const open = between('const open = (id: RowId) => {', 'const onNew = ');
    expect(open).toMatch(
      /const away = id\.kind === 'draft' && isAway\(m, id\.id\);\s+if \(!phone && !away\) Keyboard\.dismiss\(\);/u,
    );
  });
});
