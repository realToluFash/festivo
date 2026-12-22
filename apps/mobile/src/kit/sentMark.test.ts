import type { GuestMessageDelivery } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { sentMarkOf } from './guestMessages.ts';

const line = (more: Partial<GuestMessageDelivery>): GuestMessageDelivery => ({
  guestId: 'ada',
  name: 'Ada Obi',
  channel: 'sms',
  state: 'queued',
  reason: null,
  code: null,
  held: null,
  waitsForMorning: false,
  at: null,
  ...more,
});

describe('the automatic send’s receipt mark (qa’s #195696 on sc-3966)', () => {
  it.each(['sms', 'whatsapp'] as const)(
    'draws the clock for a %s waiting for 09:00, not the In progress mark',
    (channel) => {
      expect(sentMarkOf(line({ channel, waitsForMorning: true }))).toBe('waiting');
    },
  );

  it('keeps the In progress mark for a text still going out', () => {
    expect(sentMarkOf(line({}))).toBe('sending');
  });
});
