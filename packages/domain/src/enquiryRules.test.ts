import { describe, expect, it } from 'vitest';

import {
  type EnquiryTyped,
  enquiryAmount,
  enquiryFieldOf,
  enquiryGuests,
  enquiryLostLine,
  enquiryLostLineTooLong,
  enquiryNoteProblem,
  enquiryPhone,
  enquiryProblems,
  enquiryToday,
  minorUnits,
} from './enquiryRules.ts';

const TODAY = '2026-12-08';

function typed(over: Partial<EnquiryTyped> = {}): EnquiryTyped {
  return {
    clientName: 'Ama Mensah',
    country: 'GB',
    phone: '07700 900456',
    email: '',
    mind: '',
    date: '',
    guests: '',
    where: '',
    amount: '',
    currency: 'GBP',
    ...over,
  };
}

describe('enquiryProblems', () => {
  it('passes a name and a phone alone', () => {
    expect(enquiryProblems(typed(), TODAY)).toEqual([]);
  });

  it('asks for one way to reach the client, on the phone', () => {
    expect(enquiryProblems(typed({ phone: '' }), TODAY)).toEqual([
      { field: 'phone', key: 'contactMissing' },
    ]);
  });

  it('takes an email alone', () => {
    expect(enquiryProblems(typed({ phone: '', email: 'ama@example.com' }), TODAY)).toEqual([]);
  });

  it('refuses a blank, a spaces-only and a 101-character name, and takes 100', () => {
    expect(enquiryProblems(typed({ clientName: '   ' }), TODAY)[0]).toEqual({
      field: 'clientName',
      key: 'blank',
    });
    expect(enquiryProblems(typed({ clientName: 'A'.repeat(101) }), TODAY)[0]).toEqual({
      field: 'clientName',
      key: 'long',
    });
    expect(enquiryProblems(typed({ clientName: ` ${'A'.repeat(100)} ` }), TODAY)).toEqual([]);
  });

  it('accepts a fixed line as it does a mobile', () => {
    expect(enquiryProblems(typed({ phone: '020 7946 0018' }), TODAY)).toEqual([]);
  });

  it('refuses a number with letters as invalid', () => {
    expect(enquiryProblems(typed({ phone: '07400 12345O' }), TODAY)).toEqual([
      { field: 'phone', key: 'invalid' },
    ]);
  });

  it('refuses an email the account check refuses', () => {
    expect(enquiryProblems(typed({ email: 'ama@' }), TODAY)).toEqual([
      { field: 'email', key: 'shape' },
    ]);
  });

  it('refuses a past date only when it is set or changed, and takes today', () => {
    expect(enquiryProblems(typed({ date: '2026-12-07' }), TODAY)).toEqual([
      { field: 'date', key: 'passed' },
    ]);
    expect(enquiryProblems(typed({ date: TODAY }), TODAY)).toEqual([]);
    expect(enquiryProblems(typed({ date: '2026-12-01' }), TODAY, '2026-12-01')).toEqual([]);
  });

  it('refuses guests outside 1 to 100,000', () => {
    for (const guests of ['0', '100001', '1.5', 'many']) {
      expect(enquiryProblems(typed({ guests }), TODAY)).toEqual([
        { field: 'guests', key: 'wrong' },
      ]);
    }
    expect(enquiryProblems(typed({ guests: '100,000' }), TODAY)).toEqual([]);
  });

  it('refuses Where and the first note past their limits', () => {
    expect(enquiryProblems(typed({ where: 'W'.repeat(201) }), TODAY)).toEqual([
      { field: 'where', key: 'long' },
    ]);
    expect(enquiryProblems(typed({ mind: 'M'.repeat(5001) }), TODAY)).toEqual([
      { field: 'mind', key: 'long' },
    ]);
  });

  it('refuses a zero budget, too many decimals for the currency, and a currency not in ISO 4217', () => {
    expect(enquiryProblems(typed({ amount: '0' }), TODAY)).toEqual([
      { field: 'amount', key: 'low' },
    ]);
    expect(enquiryProblems(typed({ amount: '120.555' }), TODAY)).toEqual([
      { field: 'amount', key: 'decimals', places: 2 },
    ]);
    expect(enquiryProblems(typed({ amount: '1.5', currency: 'JPY' }), TODAY)).toEqual([
      { field: 'amount', key: 'decimals', places: 0 },
    ]);
    expect(enquiryProblems(typed({ amount: '10', currency: 'XXZ' }), TODAY)).toEqual([
      { field: 'currency', key: 'notCode' },
    ]);
  });

  it('lists refusals in focus order', () => {
    const fields = enquiryProblems(
      typed({ clientName: '', phone: '', guests: '0', date: '2026-01-01' }),
      TODAY,
    ).map((problem) => problem.field);

    expect(fields).toEqual(['clientName', 'phone', 'date', 'guests']);
  });
});

describe('what is sent', () => {
  it('sends the phone in E.164, and nothing for one refused', () => {
    expect(enquiryPhone('07700 900456', 'GB')).toBe('+447700900456');
    expect(enquiryPhone('0770', 'GB')).toBeNull();
    expect(enquiryPhone('', 'GB')).toBeNull();
  });

  it('sends the amount in major units and the guests as a number', () => {
    expect(enquiryAmount('30,000', 'GBP')).toBe('30000');
    expect(enquiryAmount('120.50', 'GBP')).toBe('120.50');
    expect(enquiryAmount('0', 'GBP')).toBeNull();
    expect(enquiryGuests('1,200')).toBe(1200);
    expect(minorUnits('IQD')).toBe(3);
  });

  it('saves no lost line from spaces, and refuses one past 200', () => {
    expect(enquiryLostLine('   ')).toBeNull();
    expect(enquiryLostLine(' Back in spring ')).toBe('Back in spring');
    expect(enquiryLostLineTooLong('L'.repeat(201))).toBe(true);
    expect(enquiryLostLineTooLong(` ${'L'.repeat(200)} `)).toBe(false);
  });

  it('refuses a blank note and one past 5,000', () => {
    expect(enquiryNoteProblem(' \n ')).toBe('blank');
    expect(enquiryNoteProblem('N'.repeat(5001))).toBe('long');
    expect(enquiryNoteProblem('Called back.')).toBeNull();
  });

  it('reads today in the viewer’s zone, UTC with none', () => {
    const late = new Date('2026-12-08T23:30:00Z');

    expect(enquiryToday('Africa/Lagos', late)).toBe('2026-12-09');
    expect(enquiryToday(null, late)).toBe('2026-12-08');
  });

  it('lands an API refusal on the form field it names', () => {
    expect(enquiryFieldOf('phoneNumber')).toBe('phone');
    expect(enquiryFieldOf('budgetAmount')).toBe('amount');
    expect(enquiryFieldOf('note')).toBe('mind');
    expect(enquiryFieldOf('assignedTo')).toBeNull();
  });
});
