import { describe, expect, it } from 'vitest';

import {
  type BriefingRow,
  briefingDue,
  briefingNote,
  briefingTally,
  codePoints,
  fitRules,
  rulesCount,
  sendsAgain,
} from './staffRules.ts';

const MAX = 2000;

describe('codePoints', () => {
  it('counts "Ọ̀" as two and an emoji as one', () => {
    expect(codePoints('Ọ̀')).toBe(2);
    expect(codePoints('😀')).toBe(1);
  });
});

describe('fitRules', () => {
  const full = 'a'.repeat(MAX);

  it('does not take a key typed at the limit, and does not call it a cut', () => {
    expect(fitRules(full, `${full.slice(0, 10)}b${full.slice(10)}`, MAX)).toEqual({
      text: full,
      cut: false,
    });
  });

  it('cuts a paste over a selection that lands one over, and says so', () => {
    const before = `${'a'.repeat(MAX - 5)}bbbbb`;
    const pasted = `${'a'.repeat(MAX - 5)}cccccc`;

    expect(fitRules(before, pasted, MAX)).toEqual({ text: pasted.slice(0, MAX), cut: true });
  });

  it('keeps the first 2,000 code points of a paste that goes over', () => {
    const typed = 'a'.repeat(1990) + 'Ọ̀'.repeat(6);
    const fitted = fitRules('a'.repeat(1990), typed, MAX);

    expect(fitted.cut).toBe(true);
    expect(codePoints(fitted.text)).toBe(MAX);
  });

  it('leaves text within the limit as typed', () => {
    expect(fitRules('ab', 'abc', MAX)).toEqual({ text: 'abc', cut: false });
  });
});

describe('rulesCount', () => {
  it('stays quiet below 1,800, counts from there and flags the limit', () => {
    expect(rulesCount('a'.repeat(1799), MAX)).toBeNull();
    expect(rulesCount('a'.repeat(1918), MAX)).toEqual({ n: 1918, limit: false });
    expect(rulesCount('a'.repeat(MAX), MAX)).toEqual({ n: MAX, limit: true });
  });
});

describe('briefingTally', () => {
  it('counts each of the four states', () => {
    const people = (['read', 'sent', 'sent', 'changed', 'none'] as const).map((briefing) => ({
      briefing,
    }));

    expect(briefingTally(people)).toEqual({ read: 1, sent: 2, changed: 1, none: 1 });
  });
});

describe('briefingNote', () => {
  it('names no shift before no mobile, and nothing when both are there', () => {
    expect(briefingNote({ shifts: [], mobile: null })).toBe('noShift');
    expect(briefingNote({ shifts: [1], mobile: null })).toBe('noMobile');
    expect(briefingNote({ shifts: [1], mobile: '+1' })).toBeNull();
  });

  it('names a stopped number, then a text held or waiting, which a finished event drops (sc-95657)', () => {
    const one = { shifts: [1], mobile: '+1' };
    expect(briefingNote({ ...one, textsStopped: true, linkText: null })).toBe('stopped');
    expect(briefingNote({ ...one, linkText: { state: 'held', until: null } })).toBe('held');
    expect(briefingNote({ ...one, linkText: { state: 'waits', until: '09:00' } })).toBe('waits');
    expect(briefingNote({ ...one, linkText: { state: 'sending', until: null } })).toBeNull();
    expect(briefingNote({ ...one, linkText: { state: 'held', until: null } }, true)).toBeNull();
    expect(briefingNote({ ...one, linkText: { state: 'waits', until: '09:00' } }, true)).toBeNull();
    expect(briefingNote({ ...one, textsStopped: true, linkText: null }, true)).toBe('stopped');
  });
});

describe('briefingDue', () => {
  const row = (over: Partial<BriefingRow & { id: string }>): BriefingRow & { id: string } => ({
    id: 'a',
    shifts: [1],
    mobile: '+1',
    briefing: 'none',
    contactsErased: false,
    textsStopped: false,
    linkText: null,
    ...over,
  });

  it('passes by no shift, no number, a stopped number and a text held or waiting', () => {
    const people = [
      row({ id: 'due' }),
      row({ id: 'noShift', shifts: [] }),
      row({ id: 'noMobile', mobile: null }),
      row({ id: 'stopped', textsStopped: true }),
      row({ id: 'held', linkText: { state: 'held', until: null } }),
      row({ id: 'sent', briefing: 'sent' }),
      row({ id: 'changed', briefing: 'changed' }),
    ];

    expect(briefingDue(people, 'unsent').map((one) => one.id)).toEqual(['due']);
    expect(briefingDue(people, 'changed').map((one) => one.id)).toEqual(['changed']);
  });

  it('shows Send again only on a changed row it would text', () => {
    expect(sendsAgain(row({ briefing: 'changed' }))).toBe(true);
    expect(sendsAgain(row({ briefing: 'changed', textsStopped: true }))).toBe(false);
    expect(
      sendsAgain(row({ briefing: 'changed', linkText: { state: 'waits', until: '09:00' } })),
    ).toBe(false);
    expect(sendsAgain(row({ briefing: 'sent' }))).toBe(false);
  });
});
