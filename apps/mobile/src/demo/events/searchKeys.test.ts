import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join('src', 'demo', 'events', file), 'utf8');
const list = read('EventsList.tsx');
const atTop = read('searchKeys.ts').split('export function useSearchAtTop(')[1] ?? '';

describe('Search comes back whole as it is typed in (sc-201460)', () => {
  it('hands each letter typed to the list', () => {
    expect(list).toMatch(/\btyping=\{barAwayForSearch\([^}]*\}\s+typed=\{typed\}/u);
    expect(list).toContain('useSearchAtTop(list, typing, typed)');
  });

  it('scrolls to it again with each letter it follows', () => {
    expect(atTop).toContain("const edit = editToFollow(typed, Dimensions.get('screen'));");
    expect(atTop).toMatch(/scrollTo\(\{ y: brought\.to,[^;]*;\s*\}, \[[^\]]*\bedit\b[^\]]*\]\);/u);
  });

  it('measures its place again when the phone is turned with the keyboard up', () => {
    expect(atTop).toContain('const unwatchTurn = watchTurn(bring.lift);');
  });
});
