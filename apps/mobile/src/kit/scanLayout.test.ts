import { describe, expect, it } from 'vitest';

import { tokens } from '../theme/tokens.ts';
import { UPRIGHT_HEAD_TOP, uprightFinderTop, uprightHeadMost } from './scanLayout.ts';

describe('Scan a code on an upright iPad (sc-213108)', () => {
  it.each([
    ['mini', 1133, 409.5],
    ['11-inch', 1194, 440],
  ])(
    'starts the viewfinder where an iPad %s draws it, and the warning ends above it',
    (_, height, top) => {
      expect(uprightFinderTop(height, 24)).toBe(top);
      expect(24 + UPRIGHT_HEAD_TOP + uprightHeadMost(height, 24)).toBe(top - tokens.spaceMd);
    },
  );
});
