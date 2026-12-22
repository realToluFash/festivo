import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { GUESTS_BOARDS } from './GuestsBoards.ts';
import { areaStart, titleActionsOf } from './GuestsModel.ts';

const at = { owner: true, empty: false } as const;

describe('Guests’ title row while the list loads (sc-200735)', () => {
  it('on a tablet on its side holds the room of the same actions the list arrives to', () => {
    const loading = titleActionsOf({ ...at, layout: 'landscape', phase: 'loading' });
    const arrived = titleActionsOf({ ...at, layout: 'landscape', phase: 'ok' });

    expect(loading).toEqual({ exports: true, plus: true, coming: true });
    expect(arrived).toEqual({ ...loading, coming: false });
  });

  it('holds no room for someone who will get neither', () => {
    for (const none of [{ owner: false }, { empty: true }])
      expect(titleActionsOf({ ...at, ...none, layout: 'landscape', phase: 'loading' })).toEqual({
        exports: false,
        plus: false,
        coming: true,
      });
  });

  it('draws neither on a phone or a tablet upright', () => {
    for (const layout of ['phone', 'portrait'] as const)
      expect(titleActionsOf({ ...at, layout, phase: 'loading' })).toEqual({
        exports: false,
        plus: false,
        coming: false,
      });
  });

  it('keeps the + and drops Export where the list failed', () => {
    expect(titleActionsOf({ ...at, layout: 'landscape', phase: 'failed' })).toEqual({
      exports: false,
      plus: true,
      coming: false,
    });
  });

  it('opens loading beside Assistant in the event, from the demo’s list', () => {
    expect(areaStart('listArriving').phase).toBe('loading');
    expect(GUESTS_BOARDS.map((board) => board.href)).toContain(
      '/demo/events/evt-wed-4?area=guests&state=listArriving',
    );
  });

  it('draws both as Sunk shapes that cannot be pressed or read out', () => {
    const parts = readFileSync(join('src', 'demo', 'guests', 'GuestsParts.tsx'), 'utf8');

    expect(parts.match(/\{\.\.\.\(coming && waiting\)\}/gu)).toHaveLength(2);
    expect(parts.match(/coming && styles\.sunkAction/gu)).toHaveLength(2);
    expect(parts).toMatch(/pointerEvents: 'none',\s+accessibilityElementsHidden: true,/u);
  });
});
