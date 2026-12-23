import type { GuestMessageDetails, GuestMessageRow } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { keepsNewCountdown } from './keepsNewCountdown.ts';

const countdown = { id: 'message', state: 'countdown' } satisfies Pick<
  GuestMessageDetails,
  'id' | 'state'
>;
const listed = new Map<string, GuestMessageRow['state']>([[countdown.id, 'countdown']]);
const unlisted = new Map<string, GuestMessageRow['state']>();

describe('reconciling a locally cached countdown with the Messages list (sc-176168)', () => {
  it('keeps the countdown while the current list still shows it counting', () => {
    expect(keepsNewCountdown(countdown, listed, listed)).toBe(true);
  });

  it('drops the countdown when it disappears from the list that previously showed it', () => {
    expect(keepsNewCountdown(countdown, unlisted, listed)).toBe(false);
  });

  it('keeps a just-sent countdown when neither list has seen it', () => {
    expect(keepsNewCountdown(countdown, unlisted, unlisted)).toBe(true);
    expect(keepsNewCountdown(countdown, unlisted, null)).toBe(true);
  });

  it('drops the countdown when the current list shows it as sent', () => {
    const sent = new Map<string, GuestMessageRow['state']>([[countdown.id, 'sent']]);

    expect(keepsNewCountdown(countdown, sent, listed)).toBe(false);
  });
});
