import { expect, it } from 'vitest';

import { keptOverKeys, smallBand } from './composerFit.ts';

const LARGEST = { bar: 67, tools: 56, line: 51, keys: 427 };

it('keeps Close and Send, two whole lines, and Insert and Preview over the keyboard (WG-13)', () => {
  expect(keptOverKeys(LARGEST)).toBe(67 + 56 + 2 + 2 * 51 + 427);
  expect(keptOverKeys({ ...LARGEST, keys: 0 })).toBe(67 + 56 + 2 + 2 * 51);
});

it('asks for nothing before both are measured', () => {
  expect(
    [{ bar: null }, { tools: null }].map((part) => keptOverKeys({ ...LARGEST, ...part })),
  ).toEqual([null, null]);
});

it('keeps a band over the page on one row or two, and never on three', () => {
  expect([1, 2, 3].map((rows) => smallBand(101, rows))).toEqual([101, 101, Infinity]);
});
