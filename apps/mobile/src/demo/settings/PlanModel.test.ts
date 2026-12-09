import { describe, expect, it } from 'vitest';

import {
  liveEventsFigure,
  PLAN_BOARDS,
  PLAN_STATES,
  planRows,
  planSample,
  planStateOf,
  PW,
  readerLine,
  seatsFigure,
  statusOf,
} from './PlanModel.ts';

describe('the app’s Plan (sc-3948)', () => {
  it('counts against the allowance, and over it as it is', () => {
    expect(liveEventsFigure({ used: 1, allowed: 2 })).toBe('1 of 2 live events');
    expect(liveEventsFigure({ used: 3, allowed: 2 })).toBe('3 of 2 live events');
    expect(seatsFigure({ used: 3, allowed: 3 })).toBe('3 of 3 team seats');
  });

  it('agrees the noun with its number, and says Unlimited with no limit', () => {
    expect(liveEventsFigure({ used: 1, allowed: null })).toBe('1 live event · Unlimited');
    expect(liveEventsFigure({ used: 0, allowed: null })).toBe('0 live events · Unlimited');
    expect(seatsFigure({ used: 1, allowed: null })).toBe('1 team seat · Unlimited');
  });

  it('gives Enterprise the ceiling, never Unlimited, for people per event', () => {
    const [, , people] = planRows(planSample('enterprise'));
    expect(people?.figure).toBe('Up to 10,000 people per event');
    expect(planRows(planSample('free'))[2]?.figure).toBe('Up to 100 people per event');
  });

  it('lists the rows in the AC’s order', () => {
    expect(planRows(planSample('free')).map((row) => row.label)).toEqual([
      'Live events',
      'Team seats',
      'People per event',
    ]);
  });

  it('shows a status only when the subscription is not active, in the web’s words', () => {
    expect(statusOf(planSample('free'))).toBeNull();
    expect(statusOf(planSample('enterprise'))).toBeNull();
    expect(statusOf(planSample('pastDue'))).toEqual({
      word: 'Payment failed',
      shape: 'alert',
      line: null,
    });
    expect(statusOf(planSample('overdue'))?.word).toBe('Payment overdue');
    expect(statusOf(planSample('readOnly'))).toEqual({
      word: 'Read-only',
      shape: 'lock',
      line: 'Read-only until the payment is made. Live events are running normally.',
    });
  });

  it('gives each reader one line, and billing.manage never the Ask one', () => {
    expect(readerLine(true)).toBe('The plan cannot be changed in the app.');
    expect(readerLine(false)).toBe('Ask someone who manages billing to change the plan.');
    expect(planSample('reader').manages).toBe(false);
    expect(
      PLAN_STATES.filter((state) => state !== 'reader').map((s) => planSample(s).manages),
    ).not.toContain(false);
  });

  it('never names a place, sells or prices anything', () => {
    for (const words of Object.values(PW))
      expect(words).not.toMatch(/web|website|online|upgrade|buy|price|€|\$/iu);
  });

  it('falls back to Free, and lists only states that exist', () => {
    expect(planStateOf('nonsense')).toBe('free');
    for (const board of PLAN_BOARDS.filter((one) => one.href.includes('/plan?state=')))
      expect(planStateOf(board.href.split('state=')[1])).toBe(board.href.split('state=')[1]);
  });
});
