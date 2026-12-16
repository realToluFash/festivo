import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const screen = readFileSync(join('src', 'demo', 'messages', 'MessagesScreen.tsx'), 'utf8').replace(
  /\s+/gu,
  ' ',
);
const between = (from: string, to: string) => {
  const start = screen.indexOf(from);
  const end = screen.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return screen.slice(start, end);
};

// The mobile suite has no renderer, so these read the screen's wiring. What they cannot see is
// the caret itself on a device; the Cancelled row's text, keys and pane are in CancelledAway.test.ts.
describe('A Messages row tapped once with the keys up on an iPad opens (sc-183559)', () => {
  it('lets the first tap through the tablet list instead of spending it on the keys', () => {
    const list = between('styles.listPane', '{list}');
    expect(list).toContain('keyboardShouldPersistTaps="handled"');
  });

  it('lowers the keys for any row but a Cancelled draft', () => {
    const open = between('const open = (id: RowId) => {', 'const onNew = ');
    expect(open).toContain("const away = id.kind === 'draft' && isAway(m, id.id);");
    expect(open).toContain('if (!phone && !away) Keyboard.dismiss();');
  });

  it('puts the caret in Message for a Cancelled draft on a tablet, even when a draft was already open', () => {
    const open = between('const open = (id: RowId) => {', 'const onNew = ');
    expect(open).toContain("if (away && !phone) focusAwayBody(m.open?.kind === 'draft');");

    const focus = between('const focusAwayBody = (sameKey: boolean) => {', 'const open = ');
    expect(focus).toContain('if (!sameKey) { focusBody.current = true; return; }');
    expect(focus).toContain('bodyRef.current?.focus()');

    expect(screen).toContain('const openKey = m.open == null ? null : JSON.stringify(m.open);');
    expect(screen).toContain(
      'else if (focusBody.current) { focusBody.current = false; bodyRef.current?.focus(); }',
    );
  });
});
