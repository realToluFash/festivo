import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(new URL('./EventMessages.tsx', import.meta.url), 'utf8').replace(
  /\s+/gu,
  ' ',
);
const between = (from: string, to: string) => {
  const start = page.indexOf(from);
  const end = page.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return page.slice(start, end);
};

describe('A Messages row tapped once with the keys up on an iPad opens (sc-183559)', () => {
  it('lets the first tap through the tablet list instead of spending it on the keys', () => {
    const list = between('styles.listPane, { width: landscape ? 330 : 320 }', '{listColumn}');
    expect(list).toContain('keyboardShouldPersistTaps="handled"');
  });

  it('lowers the keys beside the list only, never on a phone', () => {
    expect(between('const lowerKeysBeside = () => {', '};')).toContain(
      'if (!phone) Keyboard.dismiss();',
    );
  });

  it.each([
    ["setOpen({ kind: 'sent', row });"],
    ["setOpen({ kind: 'person', key: row.key });"],
    ["setOpen({ kind: 'automatic' });"],
    ["setOpen({ kind: 'held' });"],
    ['restoreFollowUp(first.id); setOpen((was) => ({'],
  ])('lowers the keys for a row that opens to read: %s', (opens) => {
    const at = page.indexOf(opens);
    expect(at).toBeGreaterThan(-1);
    expect(page.slice(page.lastIndexOf('onPress', at), at)).toContain('lowerKeysBeside();');
  });

  it('keeps the keys up for a Cancelled New, whose Message takes the caret', () => {
    const waiting = between('const openWaitingNew = ', 'const restoreFollowUp = ');
    expect(waiting).not.toContain('lowerKeysBeside');
    expect(waiting).not.toContain('Keyboard.dismiss');
    expect(waiting).toContain("if (open?.kind === 'new') setTimeout(focusDraftBody, SETTLED_MS);");
    expect(waiting).toContain('else focusBody.current = true;');
  });
});
