import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { AS_OF, backOf, canSend, sendHeldBy, staleOf, startOf } from './BudgetModel.ts';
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
    for (const name of ['PayerPage', 'SendAction', 'PadCard'])
      expect(bodyOf(payers, name), name).toContain('canSend(m)');
  });
});

describe('What a payer reads in place of Send (sc-168874)', () => {
  it('follows the strip: the figures after a server error, the connection without one', () => {
    expect(sendHeldBy(startOf('populated', REMOVED_PAYER))).toBeNull();
    for (const state of ['not_updated', 'payer_not_updated'] as const)
      expect(sendHeldBy(startOf(state, REMOVED_PAYER)), state).toBe('whenCurrent');
    for (const state of ['not_live', 'offline', 'reconnecting', 'payers_reconnecting'] as const)
      expect(sendHeldBy(startOf(state, REMOVED_PAYER)), state).toBe('needsConnection');
  });

  it('keeps the figures line while Try again runs', () => {
    const failed = startOf('payer_not_updated', REMOVED_PAYER);
    expect(sendHeldBy({ ...failed, link: 'retrying' })).toBe('whenCurrent');
    expect(staleOf('retrying', 'figures')?.words).toBe(staleOf('failed', 'figures')?.words);
  });

  it('reads Mark paid’s shape, and the words come from one place on the phone and the iPad', () => {
    expect(W.sendWhenCurrent).toBe('Sending a link comes back once the figures are up to date.');
    expect(W.markingWhenCurrent.replace('Marking paid', 'Sending a link')).toBe(W.sendWhenCurrent);
    const payers = source('Payers.tsx');
    expect(payers.match(/W\.sendNeedsConnection/g)).toHaveLength(1);
    expect(payers.match(/<SendHeld m=\{m\} \/>/g)).toHaveLength(2);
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
