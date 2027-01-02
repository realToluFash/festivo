import { type SharedBudget, asSharedBudget } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../i18n/index.ts';
import { retryAt, sharedView, updatedLine } from './sharedBudget.ts';

const t = i18next.getFixedT('en');
const EN = 'en-GB';

function share(fields: Record<string, unknown> = {}): SharedBudget {
  return asSharedBudget({
    scope: 'whole',
    event: { id: 'e1', name: 'Adaeze and Tunde', timeZone: 'Europe/London', currency: 'GBP' },
    sharedBy: 'Ireti Events',
    updatedAt: '2026-11-03T14:32:00+00:00',
    heads: { coming: 96, ifAllCome: 127, stillToAnswer: 31 },
    days: 3,
    total: { confirmed: '18400.40', potential: '21900.00' },
    notPriced: 0,
    perHead: { confirmed: '191.67', potential: '172.44' },
    category: null,
    payer: null,
    lines: [
      {
        label: 'Dinner',
        category: 'catering',
        basis: 'per_head',
        notPriced: false,
        cost: { confirmed: '6528.00', potential: '8636.00' },
      },
      {
        label: 'Flowers',
        category: 'flowers',
        basis: 'fixed',
        notPriced: true,
        cost: { confirmed: '0', potential: '0' },
      },
    ],
    covers: [],
    payments: {
      recorded: true,
      paid: '4000.00',
      still: { confirmed: '6500.00', potential: '6500.00' },
      next: { amount: '2500.00', vendor: 'The Landmark', dueOn: '2026-11-20' },
    },
    ...fields,
  });
}

describe('what a share shows (sc-94)', () => {
  it('says the range in whole units, with its two ends explained', () => {
    const view = sharedView(t, share(), EN);

    expect(view.figure).toBe('£18,400 to £21,900');
    expect(view.sentence).toBe(
      'Between £18,400 and £21,900, depending on how many of the 31 people still to reply say yes.',
    );
  });

  it('gives per head, paid and still to pay with the next payment on the whole budget', () => {
    const rows = sharedView(t, share(), EN).blocks[0]?.rows ?? [];

    expect(rows.map((row) => [row.title, row.line, row.value])).toEqual([
      ['Per head, settled', '96 coming', '£192'],
      ['Per head, if all come', '127 coming', '£172'],
      ['Paid', null, '£4,000'],
      ['Still to pay', 'Next: £2,500 to The Landmark, due Fri 20 Nov', '£6,500'],
    ]);
  });

  it('shows no Paid, no Still to pay and no payment row at all once payments are withheld', () => {
    const titles = sharedView(t, share({ payments: null }), EN).blocks.flatMap((block) =>
      block.rows.map((row) => row.title),
    );

    expect(titles).not.toContain('Paid');
    expect(titles).not.toContain('Still to pay');
  });

  it('says nothing is scheduled yet rather than a zero', () => {
    const rows =
      sharedView(
        t,
        share({
          payments: { recorded: false, paid: '0', still: { confirmed: '0', potential: '0' } },
        }),
        EN,
      ).blocks[0]?.rows ?? [];

    expect(rows.at(-1)).toEqual({
      title: 'Paid',
      line: 'No payments scheduled yet',
      value: 'Nothing yet',
    });
  });

  it('lines the costs in everyday words, and an unpriced one says so', () => {
    const rows = sharedView(t, share(), EN).blocks[1]?.rows ?? [];

    expect(rows).toEqual([
      {
        title: 'Dinner',
        line: 'Catering · for each guest who says yes',
        value: '£6,528 to £8,636',
      },
      { title: 'Flowers', line: 'Flowers', value: 'Not priced yet' },
    ]);
  });

  it('says how many days a per-day line is charged for', () => {
    const rows =
      sharedView(
        t,
        share({
          lines: [
            {
              label: 'Cars',
              category: 'transport',
              basis: 'per_day',
              notPriced: false,
              cost: { confirmed: '900.00', potential: '900.00' },
            },
          ],
        }),
        EN,
      ).blocks[1]?.rows ?? [];

    expect(rows[0]?.line).toBe('Transport · for each of the 3 days');
  });

  it('reads a payer’s share as theirs, with what it covers', () => {
    const view = sharedView(
      t,
      share({
        scope: 'payer',
        payer: 'Mr and Mrs Obi',
        perHead: null,
        lines: [],
        covers: [
          {
            label: 'Venue',
            notPriced: false,
            part: { confirmed: '6000.00', potential: '6000.00' },
            how: 'one',
          },
          {
            label: 'Dinner',
            notPriced: false,
            part: { confirmed: '3264.00', potential: '4318.00' },
            how: 'percent',
            percent: '50.00',
          },
        ],
        payments: {
          recorded: true,
          paid: '2000.00',
          still: { confirmed: '7264.00', potential: '8318.00' },
          next: null,
        },
      }),
      EN,
    );

    expect(view.title).toBe('Your share of Adaeze and Tunde');
    expect(view.name).toBe('Mr and Mrs Obi');
    expect(view.blocks[0]?.rows.map((row) => row.title)).toEqual(['Paid', 'Still to come']);
    expect(view.blocks[1]?.rows.map((row) => row.line)).toEqual(['all of it', 'half']);
  });

  it('words a whole, an uneven, a fixed and a rest part without naming anybody else', () => {
    const part = { confirmed: '100.00', potential: '100.00' };
    const view = sharedView(
      t,
      share({
        scope: 'payer',
        payer: 'Mr and Mrs Obi',
        perHead: null,
        lines: [],
        covers: [
          { label: 'Cake', notPriced: false, part, how: 'percent', percent: '100.00' },
          { label: 'Band', notPriced: false, part, how: 'percent', percent: '33.50' },
          { label: 'Venue', notPriced: false, part, how: 'fixed', percent: null },
          { label: 'Dinner', notPriced: false, part, how: 'rest', percent: null },
        ],
      }),
      EN,
    );

    expect(view.blocks.at(-1)?.rows.map((row) => row.line)).toEqual([
      'all of it',
      '33.5% of it',
      'a fixed amount',
      'what is left',
    ]);
  });

  it('names one category and counts what is not priced in it', () => {
    const view = sharedView(
      t,
      share({ scope: 'category', category: 'flowers', perHead: null, notPriced: 2 }),
      EN,
    );

    expect(view.title).toBe('Flowers for Adaeze and Tunde');
    expect(view.label).toBe('Flowers will cost');
    expect(view.sentence).toMatch(/2 costs not priced yet\.$/u);
  });

  it('says one figure plainly when replies cannot move it', () => {
    const view = sharedView(
      t,
      share({ total: { confirmed: '5000.00', potential: '5000.00' } }),
      EN,
    );

    expect(view.figure).toBe('£5,000');
    expect(view.sentence).toBe('Replies do not change this.');
  });

  it('says who shared it and when, in the event’s time zone on the 24-hour clock', () => {
    expect(updatedLine(t, share(), EN)).toBe('Shared by Ireti Events · Updated Tue 3 Nov at 14:32');
  });
});

describe('a locked link’s time (sc-94)', () => {
  it('reads Retry-After in seconds, and has no time without a usable one', () => {
    expect(retryAt(900, 0)?.getTime()).toBe(900_000);
    expect(retryAt(Number.NaN)).toBeNull();
    expect(retryAt(0)).toBeNull();
  });
});

describe('a share whose staff pay is left out (sc-206777)', () => {
  const STAFF = {
    label: 'Staff',
    category: 'staffing',
    basis: 'per_staff_hour',
    notPriced: false,
    erased: true,
    cost: null,
  };
  const rowsOf = (fields: Record<string, unknown>) =>
    sharedView(t, share({ staffPayExcluded: true, lines: [STAFF], ...fields }), EN);

  it('says so beside the total and each per head, and counts the line as nothing', () => {
    const view = rowsOf({});

    expect(view.sentence).toContain('Excludes staff pay.');
    expect(view.blocks[0]?.rows[0]).toMatchObject({
      line: '96 coming. Excludes staff pay.',
      value: '£192',
    });
    expect(view.blocks[1]?.rows[0]?.value).toBe('Not counted');
  });

  it('gives no figure at all when it was the only cost', () => {
    const view = rowsOf({ total: null, perHead: { confirmed: null, potential: null } });

    expect(view.figure).toBe('Not counted');
    expect(view.sentence).toBe('Excludes staff pay.');
    expect(view.blocks[0]?.rows[0]?.value).toBe('Not counted');
    expect(JSON.stringify(view)).not.toContain('£0');
  });

  it('tells a real nothing still to come from one it cannot count', () => {
    const still = (left: unknown) =>
      rowsOf({
        scope: 'payer',
        payer: { name: 'Mr and Mrs Obi' },
        payments: { recorded: true, paid: '100.00', still: left, next: null },
      })
        .blocks.flatMap((block) => block.rows)
        .find((row) => row.title === 'Still to come');

    expect(still(null)).toMatchObject({ value: 'Not counted', line: 'Excludes staff pay.' });
    expect(still({ confirmed: '0', potential: '0' })?.value).toBe('Nothing still to come');
  });
});
