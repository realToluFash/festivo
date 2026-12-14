import { describe, expect, it } from 'vitest';

import { STOP_CAUGHT_GROUP } from './ReasonsSample.ts';

describe('Messages the stop caught while they waited (sc-156159, dev3’s #172923)', () => {
  it('reads each the same on its own channel, with no line under it', () => {
    const caught = STOP_CAUGHT_GROUP.people.map((one) => [one.name, one.lines[0]]);

    expect(caught).toEqual([
      ['Hana Sato', { mark: 'notsent', word: 'SMS · Not sent: messages stopped' }],
      ['Mateo García', { mark: 'notsent', word: 'WhatsApp · Not sent: messages stopped' }],
    ]);
  });
});
