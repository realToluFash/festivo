import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { AS_OF, backOf, canSend, heldSend, reduce, staleOf, startOf } from './BudgetModel.ts';
import { REMOVED_PAYER } from './BudgetSample.ts';
import { W, say } from './BudgetWords.ts';

const source = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');

function bodyOf(text: string, name: string): string {
  const start = text.search(new RegExp(`^(export )?function ${name}\\b`, 'm'));
  expect(start, name).toBeGreaterThanOrEqual(0);
  const rest = text.slice(start + 1);
  const end = rest.search(/^(export )?(function|const) /m);
  return end < 0 ? rest : rest.slice(0, end);
}

const at = (minutes: (time: string, minutes: number) => string) =>
  minutes(AS_OF.time, AS_OF.minutes);

describe('the strip over figures that are not live (sc-93)', () => {
  it('says no connection offline, with no Try again', () => {
    expect(staleOf('offline', 'figures')).toEqual({
      words: at(say.asOf),
      tryAgain: false,
      working: null,
    });
    expect(staleOf('reconnecting', 'figures')).toEqual({
      words: at(say.asOf),
      tryAgain: false,
      working: W.reconnecting,
    });
  });

  it('says did not update after a server error, Try again until it is tapped', () => {
    const failed = staleOf('failed', 'figures');
    expect(failed).toEqual({ words: at(say.notUpdated), tryAgain: true, working: null });
    expect(failed?.words).not.toContain('No connection');
    expect(failed?.words).toContain(`${AS_OF.minutes} minutes ago`);
    expect(staleOf('retrying', 'figures')).toEqual({
      words: at(say.notUpdated),
      tryAgain: false,
      working: W.reconnecting,
    });
  });

  it('says the same of Due now’s payments', () => {
    expect(staleOf('failed', 'payments')).toEqual({
      words: at(say.paymentsNotUpdated),
      tryAgain: true,
      working: null,
    });
    expect(staleOf('retrying', 'payments')?.working).toBe(W.reconnectingPayments);
    expect(staleOf('offline', 'payments')?.words).toBe(at(say.paymentsAsOf));
  });

  it('is gone once live', () => {
    expect(staleOf('live', 'figures')).toBeNull();
    expect(staleOf('live', 'payments')).toBeNull();
  });

  it('is on every view that shows figures, the payer page too', () => {
    const views: [string, string][] = [
      ['BudgetHome.tsx', 'BudgetHome'],
      ['Payers.tsx', 'PayersNotices'],
      ['Payers.tsx', 'PayerPage'],
      ['DueNow.tsx', 'DueList'],
    ];
    for (const [file, name] of views)
      expect(bodyOf(source(file), name), name).toContain('<StaleNotice');
    for (const name of ['PayersList', 'PayersPad', 'PayersFirst'])
      expect(bodyOf(source('Payers.tsx'), name), name).toContain('<PayersNotices');
  });
});

describe('Send to a payer (sc-1300) after a server error', () => {
  it('comes back only once the view is current again, as the product', () => {
    expect(canSend(startOf('populated', REMOVED_PAYER))).toBe(true);
    for (const state of ['not_live', 'not_updated', 'reconnecting'] as const)
      expect(canSend(startOf(state, REMOVED_PAYER)), state).toBe(false);
  });

  it('is pinned on the phone only when it is offered', () => {
    expect(source('BudgetScreen.tsx')).toMatch(/view\.page === 'payer' && canSend\(m\)/);
  });

  it('is decided in one place on the phone and the iPad', () => {
    const payers = source('Payers.tsx');
    expect(payers).not.toMatch(/link === 'offline'/);
    for (const name of ['HeldSend', 'SendAction', 'PadCard'])
      expect(bodyOf(payers, name), name).toMatch(/(canSend|heldSend)\(m\)/);
    for (const name of ['PayerPage', 'PadCard'])
      expect(bodyOf(payers, name), name).toContain('<HeldSend m={m} />');
  });
});

describe('the line in place of Send (sc-168874)', () => {
  const after = (state: Parameters<typeof startOf>[0]) => heldSend(startOf(state, REMOVED_PAYER));

  it('waits for the figures after a server error, and while Try again runs', () => {
    expect(after('payer_not_updated')).toBe(W.sendWhenCurrent);
    expect(after('not_updated')).toBe(W.sendWhenCurrent);
    const retrying = reduce(startOf('payer_not_updated', REMOVED_PAYER), { type: 'retry' });
    expect(retrying.link).toBe('retrying');
    expect(heldSend(retrying)).toBe(W.sendWhenCurrent);
  });

  it('still needs a connection offline, and while the app reconnects', () => {
    expect(after('offline')).toBe(W.sendNeedsConnection);
    expect(after('not_live')).toBe(W.sendNeedsConnection);
    expect(after('reconnecting')).toBe(W.sendNeedsConnection);
  });

  it('goes once the figures are current, and Send is back', () => {
    const current = reduce(startOf('payer_not_updated', REMOVED_PAYER), { type: 'reconnected' });
    expect(heldSend(current)).toBeNull();
    expect(canSend(current)).toBe(true);
  });

  it('follows the strip: the server error reads one line, no connection the other', () => {
    for (const link of ['failed', 'retrying'] as const)
      expect(staleOf(link, 'figures')?.words).toBe(at(say.notUpdated));
    expect(staleOf('offline', 'figures')?.words).toBe(at(say.asOf));
  });
});

describe('Back from Who is paying (sc-30200)', () => {
  const payer = { page: 'payer', key: 'obi' } as const;

  it('goes from a payer to the list of payers on the phone', () => {
    expect(backOf(payer, true)).toBe('payers');
    expect(backOf({ page: 'payers' }, true)).toBe('home');
  });

  it('is the Budget tab on a tablet, which draws a payer inside Who is paying', () => {
    expect(backOf({ page: 'payers' }, false)).toBe('home');
    expect(backOf(payer, false)).toBe('home');
  });

  it('is not offered on the Budget tab itself', () => {
    expect(backOf({ page: 'home' }, true)).toBeNull();
    expect(backOf({ page: 'home' }, false)).toBeNull();
  });
});
