import { describe, expect, it } from 'vitest';

import { OPENS_ON, serviceTabs } from './serviceTabs.ts';

describe('the service tabs (sc-4009)', () => {
  it('draws Floor, then Service, with service.manage, opening on Floor', () => {
    expect(serviceTabs(true)).toEqual(['floor', 'service']);
    expect(OPENS_ON).toBe('floor');
  });

  it('draws no bar without service.manage', () => {
    expect(serviceTabs(false)).toEqual([]);
  });
});
