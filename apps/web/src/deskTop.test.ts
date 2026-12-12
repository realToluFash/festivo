import { describe, expect, it } from 'vitest';

import { fitsPhone } from './deskTop.ts';

describe('fitsPhone', () => {
  it.each(['/app/enquiries', '/app/enquiries/new', '/app/enquiries/enq_1'])(
    'fits %s to a phone, as the Enquiries demo does (sc-31226)',
    (path) => {
      expect(fitsPhone(path)).toBe(true);
    },
  );

  it.each(['/app/enquiriesx', '/app/settings', '/app/events/new'])(
    'keeps the band on %s',
    (path) => {
      expect(fitsPhone(path)).toBe(false);
    },
  );
});
