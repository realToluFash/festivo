import { afterEach, describe, expect, it } from 'vitest';

import { forgetKept, forgetStep, keepStep, keptSteps } from './floorKept.ts';

const DAY = 86_400_000;
const AT = Date.parse('2026-12-13T10:00:00Z');
const step = (token: string, xCm = 100) => ({
  token,
  items: [{ kind: 'table' as const, id: 't1', xCm, yCm: 200, version: 3 }],
});

describe('Floor plan steps kept on this device (sc-5029)', () => {
  afterEach(() => localStorage.clear());

  it('keeps steps per event and person, in the order they were made', () => {
    keepStep('ev_1', 'u_1', step('a'), AT);
    keepStep('ev_1', 'u_1', step('b'), AT);
    keepStep('ev_2', 'u_1', step('c'), AT);

    expect(keptSteps('ev_1', 'u_1', AT).map((one) => one.token)).toEqual(['a', 'b']);
    expect(keptSteps('ev_1', 'u_2', AT)).toEqual([]);
    expect(keptSteps('ev_2', 'u_1', AT).map((one) => one.token)).toEqual(['c']);
  });

  it('keeps a step kept again once, as it was last kept', () => {
    keepStep('ev_1', 'u_1', step('a', 100), AT);
    keepStep('ev_1', 'u_1', step('a', 300), AT);

    expect(keptSteps('ev_1', 'u_1', AT)).toEqual([step('a', 300)]);
  });

  it('drops them without asking seven days after the last step kept', () => {
    keepStep('ev_1', 'u_1', step('a'), AT);
    keepStep('ev_1', 'u_1', step('b'), AT + 3 * DAY);

    expect(keptSteps('ev_1', 'u_1', AT + 10 * DAY - 1)).toHaveLength(2);
    expect(keptSteps('ev_1', 'u_1', AT + 10 * DAY)).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it('forgets one step once it is saved, and all of them on Discard', () => {
    keepStep('ev_1', 'u_1', step('a'), AT);
    keepStep('ev_1', 'u_1', step('b'), AT);
    forgetStep('ev_1', 'u_1', 'a', AT);

    expect(keptSteps('ev_1', 'u_1', AT).map((one) => one.token)).toEqual(['b']);
    forgetKept('ev_1', 'u_1');
    expect(keptSteps('ev_1', 'u_1', AT)).toEqual([]);
  });

  it('discards a deletion kept by an earlier version while preserving placements', () => {
    const key = 'soirely:floorKept:ev_1:u_1';
    const placement = step('b');

    localStorage.setItem(
      key,
      JSON.stringify({
        at: AT,
        steps: [
          { token: 'a', items: [], deletes: [{ kind: 'table', id: 't2', version: 1 }] },
          placement,
        ],
      }),
    );

    expect(keptSteps('ev_1', 'u_1', AT)).toEqual([placement]);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ at: AT, steps: [placement] });
  });

  it('clears what does not read', () => {
    localStorage.setItem('soirely:floorKept:ev_1:u_1', '{not json');

    expect(keptSteps('ev_1', 'u_1', AT)).toEqual([]);
    expect(localStorage.length).toBe(0);
  });
});
