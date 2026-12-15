import { describe, expect, it } from 'vitest';

import type { LedgerEntry } from './credits.ts';
import {
  APPROVAL_ABOVE,
  CREDITS_SUPPORT_WORDS,
  type Sent,
  auditLine,
  checkCredits,
  creditsStateOf,
  leftOn,
  lineAction,
  madeOf,
  onlyLeft,
  refusedLeft,
  sendRefusal,
  sentLines,
  sentName,
  waitsForApproval,
} from './supportCredits.ts';
import { wholeIn } from './supportBilling.ts';

const LEDGER: readonly LedgerEntry[] = [
  {
    id: 'u3',
    at: '2026-12-09T17:02:00Z',
    credits: -24,
    kind: 'used',
    channel: 'whatsapp',
    units: 12,
  },
  {
    id: 'u2',
    at: '2026-12-09T09:00:00Z',
    credits: -600,
    kind: 'used',
    channel: 'whatsapp',
    units: 300,
  },
  {
    id: 'u1',
    at: '2026-12-09T08:00:00Z',
    credits: -26,
    kind: 'used',
    channel: 'assistant',
    units: 2,
  },
  { id: 'b1', at: '2026-11-02T11:48:00Z', credits: 1_000, kind: 'bought' },
];

const LINE: Sent = {
  id: 'used-whatsapp:2026-12-09',
  at: '2026-12-09T17:02:00Z',
  channel: 'whatsapp',
  units: 312,
  used: 624,
  returned: 100,
};

describe('Credits on Billing in the support console (sc-147455)', () => {
  it('knows its states and nothing else', () => {
    expect(creditsStateOf('awaiting')).toBe('awaiting');
    expect(creditsStateOf('filled')).toBeNull();
  });

  it('puts Credit back on messages sent, a day of a channel as one line, and on nothing else', () => {
    const lines = sentLines(LEDGER, { 'used-whatsapp:2026-12-09': 100 });
    expect([...lines.keys()]).toEqual(['used-whatsapp:2026-12-09']);
    const line = lines.get('used-whatsapp:2026-12-09');
    expect(line?.used).toBe(624);
    expect(line?.units).toBe(312);
    expect(line == null ? null : leftOn(line)).toBe(524);
    expect(line == null ? null : sentName(line)).toBe('WhatsApp · 312 messages, 9 Dec 2026');
  });

  it('takes a whole number from 1 and a reason, and says what is left above it', () => {
    const amount = (raw: string, left: number | null = null) =>
      checkCredits({ amount: raw, reason: 'Ticket 4260' }, left).amount;
    expect(amount('')).toBe('Enter the amount.');
    expect(amount('0')).toBe('Enter a whole number from 1.');
    expect(amount('-50')).toBe('Enter a whole number from 1.');
    expect(amount('2.5')).toBe('Enter a whole number from 1.');
    expect(amount('1')).toBeUndefined();
    expect(amount('12,000')).toBeUndefined();
    expect(amount('4 000')).toBeUndefined();
    expect(amount('4.000')).toBe('Enter a whole number from 1.');
    expect(amount('4,0000')).toBe('Enter a whole number from 1.');
    expect(amount('0,000')).toBe('Enter a whole number from 1.');
    expect(amount('600', 524)).toBe('Enter 524 or less: that is what is left on this line.');
    expect(amount('524', 524)).toBeUndefined();
    expect(amount('525', 524)).toBe('Enter 524 or less: that is what is left on this line.');
    expect(checkCredits({ amount: '5', reason: '  ' }, null).reason).toBe('Enter the reason.');
  });

  it('waits for a second agent above 10,000, and applies exactly 10,000 at once', () => {
    expect(APPROVAL_ABOVE).toBe(10_000);
    expect(waitsForApproval(10_000)).toBe(false);
    expect(waitsForApproval(10_001)).toBe(true);
  });

  it('writes the ledger line in the customer’s words, a credit back naming the line it corrects', () => {
    expect(madeOf({ kind: 'grant' }, 500, 'm1', '2026-12-11T10:42:00Z')).toMatchObject({
      words: 'Added by Soirely support',
      corrects: null,
    });
    expect(
      madeOf({ kind: 'creditBack', sent: LINE }, 400, 'm2', '2026-12-11T10:42:00Z'),
    ).toMatchObject({
      words: 'Credits returned for failed messages',
      corrects: 'WhatsApp · 312 messages, 9 Dec 2026',
    });
  });

  it('names Soirely support in the Audit log, never the agent, with the balance before and after', () => {
    const grant = { action: { kind: 'grant' } as const, credits: 500 };
    expect(auditLine('applied', grant, 96, 'Goodwill')).toBe(
      'Granted 500 credits · Soirely support · Balance 96 → 596 · Reason: Goodwill',
    );
    expect(auditLine('asked', { ...grant, credits: 15_000 }, 96, 'Renewal')).toBe(
      'Asked for a grant of 15,000 credits, awaiting approval · Soirely support · Balance 96, unchanged · Reason: Renewal',
    );
    expect(auditLine('approved', { ...grant, credits: 15_000 }, 96, 'Renewal')).toContain(
      'Balance 96 → 15,096',
    );
    expect(
      auditLine(
        'applied',
        { action: { kind: 'creditBack', sent: LINE }, credits: 400 },
        96,
        'Failed',
      ),
    ).toBe(
      'Credited back 400 credits for WhatsApp · 312 messages, 9 Dec 2026 · Soirely support · Balance 96 → 496 · Reason: Failed',
    );
    expect(auditLine('withdrawn', { ...grant, credits: 12_000 }, 96, 'Renewal')).toBe(
      'Withdrew a grant of 12,000 credits · Soirely support · Balance 96, unchanged · Reason: Renewal',
    );
    expect(auditLine('declined', { ...grant, credits: 15_000 }, 96, 'Renewal', 'Not agreed')).toBe(
      'Declined a grant of 15,000 credits · Soirely support · Balance 96, unchanged · Reason: Renewal · Declined because: Not agreed',
    );
    for (const happened of ['applied', 'asked', 'approved', 'declined', 'withdrawn'] as const) {
      expect(auditLine(happened, grant, 96, 'x')).not.toMatch(/Ana Lima|Ada Okafor/u);
    }
  });

  it('refuses an approval when the line now has less left than asked, reading the line as it is now', () => {
    const asked = { action: { kind: 'creditBack', sent: LINE } as const, credits: 400 };
    const now = (returned: number) => new Map([[LINE.id, { ...LINE, returned }]]);
    expect(refusedLeft(asked, now(LINE.used - 400))).toBeNull();
    expect(refusedLeft(asked, now(LINE.used - 124))).toBe(124);
    expect(refusedLeft({ action: { kind: 'grant' }, credits: 15_000 }, now(0))).toBeNull();
    expect(onlyLeft(124)).toBe('Only 124 credits are left on this line.');
    expect(onlyLeft(1)).toBe('Only 1 credit is left on this line.');
    expect(onlyLeft(0)).toBe('No credits are left on this line.');
  });
});

describe('a grouped amount and the second agent (sc-169217)', () => {
  it('waits for approval above 10,000 read from a grouped entry, as from the plain number', () => {
    expect(waitsForApproval(wholeIn('12,000') ?? 0)).toBe(true);
    expect(waitsForApproval(wholeIn('10,000') ?? 0)).toBe(false);
    expect(waitsForApproval(wholeIn('12.000', 'es-ES') ?? 0)).toBe(true);
    expect(waitsForApproval(wholeIn('10.000', 'es-ES') ?? 0)).toBe(false);
  });
});

describe('a line with nothing left (sc-169426)', () => {
  it('reads Credited back in full at 0 left, offers Credit back from 1, and has no action off a line', () => {
    expect(lineAction({ ...LINE, returned: 624 })).toBe('creditedBackInFull');
    expect(lineAction({ ...LINE, returned: 623 })).toBe('creditBack');
    expect(lineAction(undefined)).toBe('none');
    expect(CREDITS_SUPPORT_WORDS.creditedBackInFull).toBe('Credited back in full');
  });

  it.each([
    [1, '1'],
    [12_345, '12,345'],
  ])('gives the maximum credit back amount when %i credits are left', (left, formatted) => {
    expect(CREDITS_SUPPORT_WORDS.backHelp(left)).toBe(
      `Enter a positive whole number, up to ${formatted}. A second agent must approve amounts above 10,000.`,
    );
  });

  it('refuses under the amount what the line no longer has, in the client check’s words', () => {
    expect(sendRefusal(124, 0)).toBe('No credits are left on this line.');
    expect(sendRefusal(5, 3)).toBe('Enter 3 or less: that is what is left on this line.');
    expect(sendRefusal(3, 3)).toBeNull();
    expect(creditsStateOf('leftOpen')).toBe('leftOpen');
  });
});
