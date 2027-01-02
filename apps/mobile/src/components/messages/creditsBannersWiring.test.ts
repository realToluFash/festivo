import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const page = readFileSync(join('src', 'components', 'messages', 'EventMessages.tsx'), 'utf8');

describe('the credits banners while a page covers them (sc-163882)', () => {
  it('are on screen only while no pushed page covers the list', () => {
    expect(page).toMatch(/useCreditsBanners\([\s\S]*?open == null \|\| !pushes,\s*\);/);
    expect(page.indexOf('const pushes =')).toBeLessThan(page.indexOf('useCreditsBanners('));
  });

  it('places tablet banners above both panes and phone banners in the list', () => {
    expect(page).toMatch(
      /\{phone && \(\s*<HeldAbove style=\{styles\.heldAbove\}>\s*\{credits\.shown\.length > 0 && <View style=\{styles\.aboveRows\}>\{creditsBanners\}<\/View>\}/,
    );
    expect(page).toMatch(
      /\{credits\.shown\.length > 0 && <View style=\{styles\.across\}>\{creditsBanners\}<\/View>\}\s*<View style=\{\[styles\.panes,/,
    );
  });
});
