import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ADMIN, OWNER } from './CheckWaits.ts';
import { startOf } from './MessagesModel.ts';
import { resendOf, resendSaysOf, resendTicksOf } from './Reach.ts';

const card = readFileSync(join(__dirname, 'CheckCard.tsx'), 'utf8');
const resend = card.slice(
  card.indexOf('export function ResendCheck'),
  card.indexOf('const styles'),
);

describe('a resend short of credits (sc-3966, Decided 14 Dec on ux #169756)', () => {
  it('reads Bisi Okafor, Admin, in resendShortAsk, and the owner in resendLeftOut, both waiting', () => {
    for (const [state, waits] of [
      ['resendLeftOut', undefined],
      ['resendShortAsk', ADMIN],
    ] as const) {
      const m = startOf(state, false);
      const ticks = resendTicksOf(m, 'parking');

      expect(m.waits).toEqual(waits);
      expect(m.balance).toBe(0);
      expect(resendSaysOf(resendOf(m, 'parking', ticks), ticks, m.balance).waits).not.toEqual([]);
    }
    expect(OWNER.canBill).toBe(true);
    expect(ADMIN.canBill).toBe(false);
  });

  it('draws the ways past under the wait lines, before Send to, with no Send without', () => {
    const ways = resend.indexOf('<WaysPastFor');

    expect(resend.indexOf('says.waits.map')).toBeLessThan(ways);
    expect(ways).toBeLessThan(resend.indexOf('messages.resend.go'));
    expect(resend).toMatch(/<WaysPastFor waits=\{waits\} testID="messages\.resend" \/>/u);
    expect(resend).not.toMatch(/\bway=|onWithout/u);
  });

  it('drops the wait lines and the ways past once nothing paid is ticked', () => {
    const m = startOf('resendShortAsk', false);
    const emailOnly = { email: true, sms: false, wa: false };

    expect(resendSaysOf(resendOf(m, 'parking', emailOnly), emailOnly, 0).waits).toEqual([]);
    expect(resend).toMatch(/\{says\.waits\.length > 0 && \(/u);
  });
});
