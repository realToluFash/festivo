import { describe, expect, it } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import { bottomScrollOffset } from './scrollOffset.ts';

describe('bottomScrollOffset', () => {
  it('leaves space below the entry at the bottom of the view', () => {
    expect(bottomScrollOffset(1200, 500)).toBe(700 + tokens.spaceLg);
  });

  it('clamps the scroll offset to the top when the entry already fits', () => {
    expect(bottomScrollOffset(200, 500)).toBe(0);
  });
});
