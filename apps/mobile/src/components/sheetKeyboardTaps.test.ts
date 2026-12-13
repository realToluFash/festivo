import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const sheet = readFileSync(join('src', 'components', 'Sheet.tsx'), 'utf8');
const start = sheet.indexOf('export function SheetScrollView(');
const scrollView = sheet.slice(start, sheet.indexOf('export function useSheetRevealed(', start));

describe('A sheet with the keyboard up (sc-104480)', () => {
  it('passes a press on a control through, and lets a sheet say otherwise', () => {
    expect(scrollView).toMatch(/keyboardShouldPersistTaps="handled"\s+\{\.\.\.props\}/u);
  });

  it('leaves the keys up when the finger moved before it lifted (sc-138190)', () => {
    expect(scrollView).toMatch(
      /\{\.\.\.props\}\s+\{\.\.\.\(dragged \? \{ keyboardShouldPersistTaps: 'always' as const \} : \{\}\)\}/u,
    );
    expect(scrollView).toMatch(
      /!stillTouch\(pressed\.current, event\.nativeEvent\)\) setDragged\(true\)/u,
    );
    expect(scrollView.match(/setDragged\(false\)/gu)).toHaveLength(2);
  });
});
