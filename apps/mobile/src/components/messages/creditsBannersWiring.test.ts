import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

describe('the credits banners while a page covers them (sc-163882)', () => {
  it('are on screen only while no pushed page covers the list', () => {
    expect(page).toMatch(/useCreditsBanners\([\s\S]*?open == null \|\| !pushes,\s*\);/);
    expect(page.indexOf('const pushes =')).toBeLessThan(page.indexOf('useCreditsBanners('));
  });
});
