import { describe, expect, it } from 'vitest';

import {
  CREDIT_ACTIONS,
  type CreditAction,
  type CreditRecord,
  balanceWords,
  creditRows,
  creditWhat,
  creditsWords,
} from './AuditCredits.ts';
import {
  auditStart,
  CREDIT_RANGE,
  detailRows,
  entryLine,
  entryOf,
  matching,
  NO_FILTERS,
  whatOf,
} from './AuditModel.ts';
import { dataSayIn } from './DataSample.ts';

const NNBSP = '\u202f';
const say = dataSayIn('en-US');
const record = (action: CreditAction, credits = 15_000): CreditRecord => ({
  action,
  credits,
  balance: [96, 96],
  reason: 'Goodwill after the outage, ticket 4248',
});
const rows = (state: Parameters<typeof auditStart>[0]) => {
  const start = auditStart(state);
  const entry = entryOf(start.open);
  if (entry == null) throw new Error(`${state} opens an entry.`);

  return Object.fromEntries(
    detailRows(entry, say, start.lang).map((row) => [row.label, row.value]),
  );
};

describe('A credits entry in the Audit log (sc-169428)', () => {
  it('says what was done with its amount, for each of the ten', () => {
    expect(CREDIT_ACTIONS.map((action) => creditWhat(record(action)))).toEqual([
      'Granted 15,000 credits',
      'Asked for a grant of 15,000 credits, awaiting approval',
      'Approved a grant of 15,000 credits',
      'Declined a grant of 15,000 credits',
      'Withdrew a grant of 15,000 credits',
      'Gave 15,000 credits back for failed messages',
      'Asked for a credit back of 15,000 credits for failed messages, awaiting approval',
      'Approved a credit back of 15,000 credits for failed messages',
      'Declined a credit back of 15,000 credits for failed messages',
      'Withdrew a credit back of 15,000 credits for failed messages',
    ]);
  });

  it('reads one credit in the singular, and the reader’s number format', () => {
    expect(creditWhat(record('granted', 1))).toBe('Granted 1 credit');
    expect(creditsWords(15_000, 'fr')).toBe(`15${NNBSP}000 crédits`);
    expect(creditsWords(1, 'fr')).toBe('1 crédit');
  });

  it('shows the balance moved, or unchanged where it did not move', () => {
    expect(balanceWords({ ...record('granted', 500), balance: [96, 596] })).toBe(
      'Balance 96 → 596',
    );
    for (const action of ['grant_asked', 'grant_declined', 'grant_withdrawn'] as const)
      expect(balanceWords(record(action))).toBe('Balance 96, unchanged');
  });

  it('chooses the words by the action, so a grant clamped at 0 still reads as moved', () => {
    expect(balanceWords({ ...record('granted', 100), balance: [0, 0] })).toBe('Balance 0 → 0');
    expect(balanceWords({ ...record('grant_asked', 100), balance: [0, 0] })).toBe(
      'Balance 0, unchanged',
    );
  });

  it('opens each credits entry over the credits days', () => {
    for (const state of ['detail_credits_granted', 'detail_credits_declined_fr'] as const)
      expect(auditStart(state).filters).toEqual({ ...NO_FILTERS, range: CREDIT_RANGE });
  });

  it('gives a decline its two reasons, each a row', () => {
    expect(
      creditRows({ ...record('grant_declined'), declinedBecause: 'More than it cost.' }),
    ).toEqual([
      { label: 'Reason', value: 'Goodwill after the outage, ticket 4248' },
      { label: 'Declined because', value: 'More than it cost.' },
    ]);
  });

  it('opens a granted, an asked and a declined entry with Soirely support', () => {
    expect(rows('detail_credits_granted')).toMatchObject({
      Who: 'Soirely support',
      What: 'Granted 500 credits',
      Changes: 'Balance 96 → 596',
      Reason: 'Goodwill after the outage on Oct 13, ticket 4248',
    });
    expect(rows('detail_credits_asked')).toMatchObject({
      What: 'Asked for a grant of 15,000 credits, awaiting approval',
      Changes: 'Balance 96, unchanged',
    });
    expect(rows('detail_credits_declined')).toMatchObject({
      What: 'Declined a grant of 15,000 credits',
      Changes: 'Balance 96, unchanged',
      'Declined because': 'More than the outage cost. Grant 500 instead.',
    });
    expect(rows('detail_credits_declined_fr')).toMatchObject({
      Who: 'Assistance Soirely',
      What: `A refusé l’octroi de 15${NNBSP}000 crédits`,
      Changes: 'Solde 96, inchangé',
      Motif: 'Goodwill after the outage on Oct 13, ticket 4248',
      'Motif du refus': 'More than the outage cost. Grant 500 instead.',
    });
  });

  it('reads an entry recorded before this change the same way, and names no line', () => {
    expect(rows('detail_credits_one')).toMatchObject({
      What: 'Granted 1 credit',
      Changes: 'Balance 95 → 96',
    });
    expect(Object.values(rows('detail_credits_back')).join(' ')).not.toMatch(/None|WhatsApp ·/);
    expect(rows('detail_credits_back').What).toBe('Gave 400 credits back for failed messages');
  });

  it('opens the credits days with nothing else on them, in French too', () => {
    const start = auditStart('list_credits_fr');
    const shown = matching(start.filters);

    expect(shown).toHaveLength(9);
    expect(shown.every((entry) => entry.credits != null)).toBe(true);
    for (const entry of shown)
      expect(entryLine(entry, start.lang)).toBe('Assistance Soirely · Organisation');
    expect(shown.map((entry) => whatOf(entry, start.lang))).toContain(
      `A demandé l’octroi de 15${NNBSP}000 crédits, en attente d’approbation`,
    );
    expect(matching({ ...NO_FILTERS, person: 'Soirely support' })).toHaveLength(10);
  });
});
