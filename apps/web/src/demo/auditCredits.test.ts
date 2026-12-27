import { describe, expect, it } from 'vitest';

import {
  CREDIT_ACTIONS,
  type CreditAction,
  type CreditRecord,
  balanceWords,
  creditExport,
  creditRows,
  creditWhat,
  creditsWords,
} from './auditCredits.ts';
import { ENTRIES, NO_FILTERS, auditStart, factsOf, matching } from './auditLog.ts';

const NNBSP = '\u202f';
const entry = (id: string) => {
  const found = ENTRIES.find((one) => one.id === id);
  if (found == null) throw new Error(id);

  return found;
};
const record = (action: CreditAction, credits = 15_000): CreditRecord => ({
  action,
  credits,
  balance: [96, 96],
  reason: 'Goodwill after the outage, ticket 4248',
});

describe('A credits entry in the Audit log (sc-169428)', () => {
  it('says what was done with its amount, for each of the ten', () => {
    const lines = Object.fromEntries(
      CREDIT_ACTIONS.map((action) => [
        action,
        creditWhat(
          record(
            action,
            action === 'granted'
              ? 500
              : action === 'grant_withdrawn'
                ? 12_000
                : action === 'credited_back'
                  ? 400
                  : 15_000,
          ),
        ),
      ]),
    );

    expect(lines).toEqual({
      granted: 'Granted 500 credits',
      grant_asked: 'Asked for a grant of 15,000 credits, awaiting approval',
      grant_approved: 'Approved a grant of 15,000 credits',
      grant_declined: 'Declined a grant of 15,000 credits',
      grant_withdrawn: 'Withdrew a grant of 12,000 credits',
      credited_back: 'Gave 400 credits back for failed messages',
      credit_back_asked:
        'Asked for a credit back of 15,000 credits for failed messages, awaiting approval',
      credit_back_approved: 'Approved a credit back of 15,000 credits for failed messages',
      credit_back_declined: 'Declined a credit back of 15,000 credits for failed messages',
      credit_back_withdrawn: 'Withdrew a credit back of 15,000 credits for failed messages',
    });
  });

  it('reads one credit in the singular, and the reader’s number format', () => {
    expect(creditWhat(record('granted', 1))).toBe('Granted 1 credit');
    expect(creditWhat(record('grant_approved'), 'fr')).toBe(
      `A approuvé l’octroi de 15${NNBSP}000 crédits`,
    );
    expect(creditsWords(1, 'fr')).toBe('1 crédit');
    expect(creditsWords(1_000_000, 'fr')).toBe(`1${NNBSP}000${NNBSP}000 de crédits`);
  });

  it('shows the balance moved, or unchanged where it did not move', () => {
    expect(balanceWords({ ...record('granted', 500), balance: [96, 596] })).toBe(
      'Balance 96 → 596',
    );
    for (const action of ['grant_asked', 'grant_declined', 'grant_withdrawn'] as const)
      expect(balanceWords(record(action))).toBe('Balance 96, unchanged');
    expect(balanceWords(record('grant_declined'), 'fr')).toBe('Solde 96, inchangé');
  });

  it('chooses the words by the action, so a grant clamped at 0 still reads as moved', () => {
    expect(balanceWords({ ...record('granted', 100), balance: [0, 0] })).toBe('Balance 0 → 0');
    expect(balanceWords({ ...record('grant_asked', 100), balance: [0, 0] })).toBe(
      'Balance 0, unchanged',
    );
  });

  it('opens each credits entry over the credits days', () => {
    for (const state of ['detail_credits_granted', 'detail_credits_declined_fr'])
      expect(auditStart(state).filters).toEqual({
        ...NO_FILTERS,
        from: '2026-10-09',
        to: '2026-10-15',
      });
  });

  it('gives a decline its two reasons, each a row', () => {
    const declined = { ...record('grant_declined'), declinedBecause: 'More than the outage cost.' };

    expect(creditRows(declined)).toEqual([
      { label: 'Reason', value: 'Goodwill after the outage, ticket 4248' },
      { label: 'Declined because', value: 'More than the outage cost.' },
    ]);
    expect(creditRows(record('grant_asked')).map((row) => row.label)).toEqual(['Reason']);
  });

  it('exports the same words in its what and changes columns', () => {
    expect(
      creditExport({ ...record('grant_declined'), declinedBecause: 'More than the outage cost.' }),
    ).toEqual({
      what: 'Declined a grant of 15,000 credits',
      changes:
        'Balance 96, unchanged; Reason: Goodwill after the outage, ticket 4248; Declined because: More than the outage cost.',
    });
    expect(creditExport(record('grant_asked'), 'fr').changes).toBe(
      'Solde 96, inchangé; Motif\u00a0: Goodwill after the outage, ticket 4248',
    );
  });

  it('reads an entry recorded before this change the same way, from what it recorded', () => {
    const facts = Object.fromEntries(
      factsOf(entry('grantedOne'), 'en-GB', 'Europe/London').map((fact) => [
        fact.label,
        fact.value,
      ]),
    );

    expect(facts).toMatchObject({
      Who: 'Soirely support',
      What: 'Granted 1 credit',
      Changes: 'Balance 95 → 96',
      Reason: 'Rounding after a refund, ticket 4190',
      'Type and action': 'Organisation · organisation.credits_granted',
    });
    expect(Object.values(facts).join(' ')).not.toMatch(/Credits: None|None →/);
  });

  it('names no line on a credit back, and reads Soirely support in French', () => {
    const back = entry('creditedBack');
    const facts = factsOf(back, 'fr-FR', 'Europe/London', 'fr');

    expect(facts.map((fact) => fact.value).join(' ')).not.toMatch(/WhatsApp ·|messages ·/);
    expect(facts.find((fact) => fact.label === 'Who')?.value).toBe('Assistance Soirely');
    expect(facts.find((fact) => fact.label === 'What')?.value).toBe(
      'A restitué 400 crédits pour des messages en échec',
    );
  });

  it('opens the credits days with nothing else on them', () => {
    const shown = matching(ENTRIES, auditStart('list_credits').filters, 'Europe/London');

    expect(shown.every((one) => one.credits != null)).toBe(true);
    expect(shown).toHaveLength(9);
    expect(matching(ENTRIES, { ...NO_FILTERS, person: 'Soirely support' })).toHaveLength(10);
  });
});
