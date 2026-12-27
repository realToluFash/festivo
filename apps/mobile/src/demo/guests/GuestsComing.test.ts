import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { GUESTS_BOARDS } from './GuestsBoards.ts';
import { areaStart, titleActionsOf } from './GuestsModel.ts';

const at = { owner: true, empty: false } as const;

describe('Guests’ title row while the list loads (sc-200735)', () => {
  it('on a tablet on its side keeps the room of the same actions whichever way the load ends', () => {
    const arrived = { exports: true, plus: true };
    const side = { ...at, layout: 'landscape' } as const;

    expect(titleActionsOf({ ...side, phase: 'ok' })).toEqual({ ...arrived, held: null });
    expect(titleActionsOf({ ...side, phase: 'loading' })).toEqual({ ...arrived, held: 'sunk' });
    expect(titleActionsOf({ ...side, phase: 'failed' })).toEqual({ ...arrived, held: 'unseen' });
    expect(titleActionsOf({ ...side, phase: 'ok', empty: true })).toEqual({
      ...arrived,
      held: 'unseen',
    });
  });

  it('holds no room for someone who will get neither', () => {
    for (const phase of ['loading', 'failed'] as const)
      expect(titleActionsOf({ ...at, owner: false, layout: 'landscape', phase })).toMatchObject({
        exports: false,
        plus: false,
      });
  });

  it('holds nothing on a phone or a tablet upright', () => {
    for (const layout of ['phone', 'portrait'] as const) {
      expect(titleActionsOf({ ...at, layout, phase: 'loading' })).toEqual({
        exports: false,
        plus: false,
        held: null,
      });
      expect(titleActionsOf({ ...at, layout, phase: 'failed' })).toEqual({
        exports: false,
        plus: true,
        held: null,
      });
      expect(titleActionsOf({ ...at, layout, phase: 'ok', empty: true })).toEqual({
        exports: false,
        plus: false,
        held: null,
      });
    }
  });

  it('opens loading beside Assistant in the event, from the demo’s list', () => {
    expect(areaStart('listArriving').phase).toBe('loading');
    expect(GUESTS_BOARDS.map((board) => board.href)).toContain(
      '/demo/events/evt-wed-4?area=guests&state=listArriving',
    );
  });

  it('draws both as Sunk shapes that cannot be pressed or read out', () => {
    const parts = readFileSync(join('src', 'demo', 'guests', 'GuestsParts.tsx'), 'utf8');

    expect(parts.match(/\{\.\.\.\(held != null && waiting\)\}/gu)).toHaveLength(2);
    expect(parts.match(/held === 'sunk' && styles\.sunkAction/gu)).toHaveLength(2);
    expect(parts).toMatch(/pointerEvents: 'none',\s+accessibilityElementsHidden: true,/u);
  });

  it('draws neither where no list comes, and keeps their room only beside Assistant', () => {
    const parts = readFileSync(join('src', 'demo', 'guests', 'GuestsParts.tsx'), 'utf8');

    expect(parts).toMatch(/<View style=\{held != null && styles\.unseen\}>\{extra\}<\/View>/u);
    expect(parts).toMatch(/<View style=\{held != null && styles\.unseen\}>\s*<TopPrimary/u);
    expect(parts).toMatch(/unseen: \{ opacity: 0 \}/u);
    expect(parts).toMatch(
      /const holds = held !== 'unseen' \|\| pane != null;\s+const plus = adds && holds;\s+const extra = holds \? exports : null;/u,
    );
  });

  it('ends the row with Assistant, under the bell, whatever stands before it', () => {
    const parts = readFileSync(join('src', 'demo', 'guests', 'GuestsParts.tsx'), 'utf8');

    expect(parts).toMatch(/under && layout === 'landscape' && styles\.atEnd/u);
    expect(parts).toMatch(/atEnd: \{ marginLeft: 'auto' \}/u);
  });

  it('stands as tall as the app’s: 48 on a phone, and no floor of its own on a tablet', () => {
    const parts = readFileSync(join('src', 'demo', 'guests', 'GuestsParts.tsx'), 'utf8');

    expect(parts).toMatch(
      /rowStyle = \[styles\.titleRow, layout === 'phone' && styles\.phoneTitleRow\];/u,
    );
    expect(parts.match(/\{styles\.titleRow\}/gu)).toBeNull();
    expect(parts).toMatch(
      / titleRow: \{ flexDirection: 'row', alignItems: 'center', gap: tokens\.spaceMd \},\s+phoneTitleRow: \{ minHeight: tokens\.sizeHitPhonePrimary \},/u,
    );
    const line = /line=\{(?:layout === 'phone'|phone) \? 1\.12 : undefined\}/u;
    expect(parts).toMatch(line);
    expect(readFileSync(join('src', 'components', 'GuestsHeading.tsx'), 'utf8')).toMatch(line);
  });

  it('is what the screen draws, and listArriving brings the list by itself', () => {
    const screen = readFileSync(join('src', 'demo', 'guests', 'GuestsScreen.tsx'), 'utf8');

    expect(screen).toMatch(/held=\{titleActions\.held\}/u);
    expect(screen).toMatch(/plus=\{titleActions\.plus\}/u);
    expect(screen).toMatch(/exportShown = titleActions\.exports && /u);
    expect(screen).toMatch(
      /state !== 'listArriving'\) return undefined;\s+const arrives = setTimeout\(\(\) => setPhase\('ok'\), LIST_ARRIVES_MS\);/u,
    );
  });
});
