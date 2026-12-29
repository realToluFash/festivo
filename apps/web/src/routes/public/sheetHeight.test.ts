import { describe, expect, it } from 'vitest';

import { cssRule, stylesheet } from '../../test-styles.ts';

describe('a sheet on a phone whose browser bars are showing (sc-211832)', () => {
  it.each([
    ['Add walk-in', '.ci-sheet', 'doorCheckIn.css', 'calc(100dvh - 48px)'],
    ['Send back', '.flr-sheet', 'floor.css', '90dvh'],
  ])('%s is no taller than the visible page and scrolls inside', (_name, selector, file, limit) => {
    const sheet = cssRule(selector, stylesheet(import.meta.dirname, file));

    expect(sheet).toContain(`max-height: ${limit};`);
    expect(sheet).toContain('overflow-y: auto;');
  });
});
