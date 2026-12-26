import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  asCancellationQuestion,
  asCancellationTold,
  asSupportCancellations,
  asSupportNotice,
} from './supportCancellations.ts';

/** The answers as SupportCancellationsTest proves the API gives them. */
const { card, notice } = JSON.parse(
  readFileSync(
    new URL(
      '../../../services/api/tests/Fixtures/SupportBilling/cancellations.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as { card: unknown; notice: unknown };

describe('support cancellations (sc-202823)', () => {
  it('reads the purchases and each case', () => {
    const { purchases, cases } = asSupportCancellations(card);

    expect(purchases.map(({ number }) => number)).toEqual(['2026-12-0407', '2026-11-0318']);
    expect(cases[0]).toMatchObject({
      standing: 'open',
      effective: '2026-11-09',
      due: { on: '2026-11-23', overdue: true },
    });
  });

  it('reads notice evidence, and null for a payment that has none to give', () => {
    expect(asSupportNotice(notice)?.entries.map(({ superseded }) => superseded)).toEqual([
      false,
      true,
    ]);
    expect(asSupportNotice(null)).toBeNull();
  });

  it('reads no question as null, and a missing answer as nothing told', () => {
    expect(asCancellationQuestion({ question: null })).toBeNull();
    expect(asCancellationQuestion({ question: { choices: [] } })).toEqual({ choices: [] });
    expect(asCancellationTold({ told: [{ code: 'recorded', params: {} }] })).toHaveLength(1);
    expect(asCancellationTold(null)).toEqual([]);
  });
});
