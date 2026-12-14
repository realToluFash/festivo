import type { PayerSending } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { heldLineKey, sendGoesOut, sendOffer } from './payerSends.ts';

const sending = (state: PayerSending['state']): PayerSending => ({
  state,
  opens: state === 'opened' ? 2 : 0,
  lastOpenedAt: state === 'opened' ? '2030-11-02T10:00:00Z' : null,
  passphrase: false,
});

describe('Send without a connection (sc-1300, Everywhere)', () => {
  it('is not offered, whatever the link’s state, and the connection line shows instead', () => {
    for (const state of ['never', 'sent', 'opened', 'ended'] as const) {
      expect(sendOffer(sending(state), false, false)).toBe('offline');
      expect(sendOffer(sending(state), false, true)).toBe('offline');
    }
  });

  it('sends nothing, neither a first link nor one it cannot check again', () => {
    expect(sendGoesOut(sending('never'), false, false)).toBe(false);
    expect(sendGoesOut(sending('sent'), false, false)).toBe(false);
    expect(sendGoesOut(sending('opened'), false, false)).toBe(false);
  });
});

describe('Send with a connection (sc-1300)', () => {
  it('makes the link when none is live and shares it again otherwise, staying primary while busy', () => {
    expect(sendOffer(sending('never'), true, false)).toBe('first');
    expect(sendOffer(sending('ended'), true, false)).toBe('first');
    expect(sendOffer(sending('sent'), true, false)).toBe('again');
    expect(sendOffer(sending('opened'), true, false)).toBe('again');
    expect(sendOffer(sending('opened'), true, true)).toBe('first');
  });

  it('goes out once at a time, and never for anyone who may not send', () => {
    expect(sendGoesOut(sending('sent'), true, false)).toBe(true);
    expect(sendGoesOut(sending('sent'), true, true)).toBe(false);
    expect(sendGoesOut(null, true, false)).toBe(false);
    expect(sendOffer(null, true, false)).toBe('none');
  });
});

describe('The line in place of Send (sc-168874)', () => {
  it('follows the strip: a failed refresh waits for the figures, no connection for one', () => {
    expect(heldLineKey(true)).toBe('eventBudget.payers.whenCurrent');
    expect(heldLineKey(false)).toBe('eventBudget.payers.needsConnection');
  });
});
