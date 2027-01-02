import { describe, expect, it } from 'vitest';

import {
  type BudgetLineInput,
  type BudgetTotalsInput,
  type ProblemReader,
  amountOfMinor,
  categoriesOf,
  lineState,
  liveWords,
  minorMoney,
  minorOf,
  paymentRefusal,
  rowLine,
  wholeMoney,
} from './budgetLines.ts';

const t = (key: string, values?: Record<string, string | number>) =>
  values == null || Object.keys(values).length === 0 ? key : `${key} ${JSON.stringify(values)}`;

const line = (over: Partial<BudgetLineInput> = {}): BudgetLineInput => ({
  id: 'dinner',
  label: 'Dinner',
  category: 'catering',
  basis: 'per_head',
  rate: '68.00',
  amount: null,
  currency: 'GBP',
  notPriced: false,
  quantity: { count: 96, source: 'accepted', reason: null },
  cost: { confirmed: '6528.00' },
  ...over,
});

const totals = (over: Partial<BudgetTotalsInput> = {}): BudgetTotalsInput => ({
  currency: 'GBP',
  confirmed: '6528.00',
  potential: '9044.00',
  notPriced: 0,
  perHead: { confirmed: { heads: 96 } },
  lines: [line()],
  ...over,
});

describe('the three kinds of line, the same on the web and in the app (sc-85, 31 Oct, sc-75696)', () => {
  it('reads a line the API counts as waiting for a price as Not priced, and a priced line counting 0 as Nothing yet', () => {
    expect(lineState(line({ notPriced: true }))).toBe('notPriced');
    expect(lineState(line({ quantity: { count: 0, source: 'accepted', reason: null } }))).toBe(
      'nothingYet',
    );
    expect(lineState(line({ basis: 'fixed', rate: null, amount: '0.00' }))).toBe('priced');
  });

  it('never reads staff time as Not priced', () => {
    expect(lineState(line({ basis: 'per_staff_hour', notPriced: true }))).toBe('priced');
  });

  it('words each kind in its own way', () => {
    expect(rowLine(t, line({ notPriced: true }), 'en-GB')).toBe('noPriceYet');
    expect(
      rowLine(
        t,
        line({ quantity: { count: 0, source: 'accepted', reason: 'no_answers' } }),
        'en-GB',
      ),
    ).toBe(
      'unit.per_head {"rate":"£68.00"} · nothingYet · reason.no_answers {"defaultValue":"reason.none"}',
    );
    expect(rowLine(t, line({ basis: 'fixed', rate: null, amount: '450.00' }), 'en-GB')).toBe(
      'source.fixed',
    );
  });

  it('lists the categories the lines use, in the order given', () => {
    const lines = [line({ category: 'venue' }), line({ category: 'catering' })];

    expect(categoriesOf(['catering', 'flowers', 'venue'], lines)).toEqual(['catering', 'venue']);
  });
});

describe('money', () => {
  it('writes whole units for a total and the minor unit for a rate, at the currency’s decimals', () => {
    expect(wholeMoney('6528.40', 'GBP', 'en-GB')).toBe('£6,528');
    expect(minorMoney('68', 'GBP', 'en-GB')).toBe('£68.00');
    expect(minorMoney('3500', 'JPY', 'en-GB')).toMatch(/3,500$/u);
    expect(minorOf('68.05', 'GBP')).toBe(6805);
    expect(amountOfMinor(6805, 'GBP')).toBe('68.05');
  });
});

describe('the live line (sc-85, sc-93)', () => {
  it('says a line back with an id already shown was put back, and one never shown was added', () => {
    const was = totals({ confirmed: '0.00', lines: [] });

    expect(liveWords(t, was, totals(), 'en-GB', new Set(['dinner']))).toMatch(/^live\.putBack /u);
    expect(liveWords(t, was, totals(), 'en-GB')).toMatch(/^live\.added /u);
  });

  it('says a line added with no price was added with no price, and the new count', () => {
    const now = totals({ lines: [line(), line({ id: 'arch', notPriced: true })], notPriced: 1 });

    expect(liveWords(t, totals(), now, 'en-GB')).toMatch(
      /^live\.addedNoPrice .* notPricedCount \{"count":1\}\.$/u,
    );
  });

  it('says how many more said yes when no line moved', () => {
    const now = totals({ confirmed: '6664.00', perHead: { confirmed: { heads: 98 } } });

    expect(liveWords(t, totals(), now, 'en-GB')).toBe(
      'live.moreHeads {"count":2,"change":"live.up {\\"amount\\":\\"£136\\"}"}',
    );
  });

  it('says nothing when nothing a reader sees moved', () => {
    expect(liveWords(t, totals(), totals(), 'en-GB')).toBeNull();
  });
});

describe('the live line when only the upper figure moved (sc-160227)', () => {
  it('names the upper figure and the difference between the printed figures, up and down', () => {
    const range = totals({ potential: '9124.00' });

    expect(liveWords(t, totals(), range, 'en-GB')).toBe(
      'live.counts {"change":"live.upperUp {\\"amount\\":\\"£80\\"}"}',
    );
    expect(liveWords(t, range, totals(), 'en-GB')).toBe(
      'live.counts {"change":"live.upperDown {\\"amount\\":\\"£80\\"}"}',
    );
  });

  it('ends a cost change that moves only the upper figure the same way', () => {
    const now = totals({ potential: '9134.00', lines: [line(), line({ id: 'drinks' })] });

    expect(liveWords(t, totals(), now, 'en-GB')).toMatch(
      /^live\.added .*live\.upperUp \{\\"amount\\":\\"£90\\"\}/u,
    );
  });

  it('says the total is the same when the printed upper figure did not move, never by £0', () => {
    const now = totals({ potential: '9044.40' });

    expect(liveWords(t, totals(), now, 'en-GB')).toBe('live.counts {"change":"live.same"}');
  });

  it('leads with the settled total whenever it moved, whatever the upper figure did', () => {
    const now = totals({ confirmed: '6664.00', potential: '9200.00' });

    expect(liveWords(t, totals(), now, 'en-GB')).toBe(
      'live.counts {"change":"live.up {\\"amount\\":\\"£136\\"}"}',
    );
  });
});

describe('a Mark paid refusal no field can fix (sc-88)', () => {
  const problem = (code: string, fields: Record<string, string> = {}): ProblemReader => ({
    is: (asked) => asked === code,
    fieldErrors: () => fields,
  });

  it('reads already paid, cancelled, not on the plan and a currency the event does not use', () => {
    expect(paymentRefusal(problem('payment_already_paid'))).toBe('paid');
    expect(paymentRefusal(problem('payment_cancelled'))).toBe('cancelled');
    expect(paymentRefusal(problem('plan_required'))).toBe('plan');
    expect(paymentRefusal(problem('validation_failed', { currency: 'No.' }))).toBe('currency');
  });

  it('leaves anything else to the form, a date in the future among them', () => {
    expect(paymentRefusal(problem('validation_failed', { paidOn: 'Ahead.' }))).toBeNull();
    expect(paymentRefusal(null)).toBeNull();
  });
});
