import { asSourcePreview, type BudgetSource, type SourceLine } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import {
  fromEvents,
  learnedRow,
  lineSays,
  nameProblem,
  previewLine,
  sourceLine,
} from './budgetTemplates.ts';

const t = i18next.getFixedT('en');
const EN = 'en-GB';

const LISBON: BudgetSource = {
  kind: 'event',
  id: 'lisbon',
  name: 'the Lisbon wedding',
  type: 'wedding',
  startsOn: '2026-10-17',
  city: 'Lisbon',
  costs: 11,
  currency: 'EUR',
};

function line(fields: Partial<SourceLine> = {}): SourceLine {
  return {
    label: 'Dinner',
    category: 'catering',
    basis: 'per_head',
    rate: '51.00',
    planned: '48.00',
    actual: false,
    fallback: null,
    charge: null,
    ...fields,
  };
}

describe('the sample-size caveat', () => {
  it('follows the count against 3, not a plural form', () => {
    expect([1, 2, 3, 4].map((count) => fromEvents(t, count))).toEqual([
      'From 1 event, so not a pattern yet.',
      'From 2 events, so not a pattern yet.',
      'From 3 events.',
      'From 4 events.',
    ]);
  });

  it('is in every Calibration figure', () => {
    expect(
      learnedRow(
        t,
        {
          category: 'flowers',
          planned: '2100.00',
          actual: '2226.00',
          variance: { amount: '126.00', percent: '6.0' },
          events: 2,
        },
        'GBP',
        EN,
      ),
    ).toEqual({
      line: 'Planned £2,100 · paid £2,226 · From 2 events, so not a pattern yet.',
      value: '£126 over, 6.0%',
    });
  });

  it("shows the server's variance as it is, never one worked in the browser", () => {
    expect(
      learnedRow(
        t,
        {
          category: 'flowers',
          planned: '200.00',
          actual: '212.10',
          variance: { amount: '12.10', percent: '6.1' },
          events: 3,
        },
        'GBP',
        EN,
      ).value,
    ).toBe('£12 over, 6.1%');
    expect(
      learnedRow(
        t,
        {
          category: 'flowers',
          planned: '200.00',
          actual: '187.90',
          variance: { amount: '-12.10', percent: '-6.1' },
          events: 3,
        },
        'GBP',
        EN,
      ).value,
    ).toBe('£12 under, 6.1%');
  });
});

describe('a template name', () => {
  it('is trimmed, required and at most 80 characters', () => {
    expect(nameProblem('   ')).toBe('blank');
    expect(nameProblem('é'.repeat(81))).toBe('long');
    expect(nameProblem(` ${'é'.repeat(80)} `)).toBeNull();
  });
});

describe('a cost as it comes across', () => {
  it('says what it came to, in whole units', () => {
    expect(
      lineSays(
        t,
        line({ actual: true }),
        { ...LISBON, currency: 'GBP', name: 'the Adeyemi wedding' },
        'GBP',
        EN,
      ),
    ).toBe('From the Adeyemi wedding, where this came to £51 a head against £48 planned.');
  });

  it('names the currency it was priced in, by its code', () => {
    expect(lineSays(t, line({ rate: '0.00', fallback: 'other_currency' }), LISBON, 'GBP', EN)).toBe(
      'Priced in EUR on the Lisbon wedding. Enter a price in GBP.',
    );
    expect(previewLine(t, { source: LISBON, concluded: true, lines: [line()] }, 'GBP')).toBe(
      '1 cost, priced in EUR. Nothing is converted.',
    );
  });

  it('says a menu line takes its cost from the menu, as the server sends it', () => {
    const preview = asSourcePreview({
      source: LISBON,
      concluded: true,
      lines: [line({ basis: 'from_menu', rate: null, planned: null, fallback: 'from_menu' })],
    });
    const [menu] = preview?.lines ?? [];

    expect(menu?.fallback).toBe('from_menu');
    expect(menu && lineSays(t, menu, LISBON, 'EUR', EN)).toBe(
      'Its cost comes from the menu, so it takes no rate here.',
    );
  });

  it('says why it stays at its planned rate', () => {
    expect(lineSays(t, line({ fallback: 'shared_quote' }), LISBON, 'EUR', EN)).toBe(
      'At its planned rate: its quote covered several costs.',
    );
  });

  it('shows a charge only when one came across', () => {
    expect(lineSays(t, line({ actual: false }), LISBON, 'EUR', EN)).toBe('Per head');
    expect(
      lineSays(
        t,
        line({
          rate: '40.12',
          charge: { source: 'category', markup: '12.5', price: null, charged: '45.14' },
        }),
        LISBON,
        'EUR',
        EN,
      ),
    ).toBe('Per head · Charged at €45.14 a head · 12.5% markup');
    expect(
      lineSays(
        t,
        line({ charge: { source: 'event', markup: '0', price: null, charged: '51.00' } }),
        LISBON,
        'EUR',
        EN,
      ),
    ).toBe('Per head · At cost, chosen');
  });
});

describe('a source', () => {
  it('says when, where, how many costs and in what', () => {
    expect(sourceLine(t, LISBON, EN)).toBe('17 Oct 2026 · Lisbon · 11 costs · in EUR');
    expect(sourceLine(t, { ...LISBON, kind: 'template', startsOn: null, city: null }, EN)).toBe(
      'A template · 11 costs · in EUR',
    );
  });
});
