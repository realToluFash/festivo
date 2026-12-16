import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ADMIN, OWNER } from './CheckWaits.ts';
import { reduce, startOf } from './MessagesModel.ts';
import { reachViewOf, resendOf, resendSaysOf, resendTicksOf } from './Reach.ts';

const card = readFileSync(join(__dirname, 'CheckCard.tsx'), 'utf8');
const resend = card.slice(
  card.indexOf('export function ResendCheck'),
  card.indexOf('const styles'),
);
const reached = readFileSync(join(__dirname, 'WhoReached.tsx'), 'utf8');
const trySmsOpen = reached.slice(
  reached.indexOf('function TrySmsOpen'),
  reached.indexOf('export interface RowActions'),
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
    expect(resend).toMatch(
      /<WaysPastFor\s+waits=\{asked \? \{ \.\.\.waits, ask: 'sent' \} : waits\}/u,
    );
    expect(resend).not.toMatch(/\bway=|onWithout/u);
  });

  it('drops the wait lines and the ways past once nothing paid is ticked', () => {
    const m = startOf('resendShortAsk', false);
    const emailOnly = { email: true, sms: false, wa: false };

    expect(resendSaysOf(resendOf(m, 'parking', emailOnly), emailOnly, 0).waits).toEqual([]);
    expect(resend).toMatch(/\{says\.waits\.length > 0 && \(/u);
  });

  it('keeps the owners asked when SMS is unticked and ticked again (lead, #6751)', () => {
    expect(resend).toMatch(/const \[asked, setAsked\] = useState\(false\)/u);
    expect(resend).toMatch(/onAsked=\{\(\) => setAsked\(true\)\}/u);
  });

  it('gives Bisi Ask an owner on Try SMS instead, not the app’s credits line (lead, #6751)', () => {
    const m = reduce(startOf('resendShortAsk', false), { type: 'resending', open: false });
    const of = m.open?.kind === 'reached' ? m.open.of : 'parking';
    const offered = reachViewOf(m, of)
      .groups.flatMap((group) => group.people)
      .filter((person) => person.trySms === true);
    const first = offered[0];
    if (first == null) throw new Error('nobody offered Try SMS instead');
    const open = reduce(m, { type: 'trySms', key: first.key });
    const trying = reachViewOf(open, of)
      .groups.flatMap((group) => group.people)
      .find((person) => person.key === first.key)?.trying;

    expect(open.waits?.canBill).toBe(false);
    expect(trying?.waits).not.toBeNull();
    expect(trySmsOpen).toMatch(/trying\.waits && waits\.canBill && W\.creditsNotInApp/u);
    expect(trySmsOpen).toMatch(/\{waits\.canBill && \(\s*<Text/u);
    const group = trySmsOpen.indexOf('</View>\n      {trying.waits != null && !waits.canBill');
    expect(group).toBeGreaterThan(-1);
    expect(trySmsOpen.indexOf('<WaysPastFor')).toBeGreaterThan(group);
    expect(reached).toMatch(/waits=\{waits\}\s+refFor=\{refFor\}/u);
  });
});
