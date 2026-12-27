import { describe, expect, it } from 'vitest';

import { reduce } from './SeatingActs.ts';
import {
  LONG_LAYOUT,
  LW,
  byName,
  countsOf,
  labelOf,
  layoutSay,
  sampleLayouts,
  sizeOf,
} from './SeatingLayouts.ts';
import { startOf } from './SeatingStart.ts';

const layout = (id: string) => {
  const found = sampleLayouts().find((l) => l.id === id);
  if (found == null) throw new Error(id);
  return found;
};

describe('the organisation’s layouts (sc-158852)', () => {
  it('counts tables only, and usable seats at tables, rows and single seats', () => {
    expect(countsOf(layout('lay-garden'))).toBe('12 tables · 104 seats');
    expect(countsOf(layout('lay-lawn'))).toBe('0 tables · 96 seats');
  });

  it('writes sizes in metres, and in feet and inches for an organisation in the US', () => {
    const m = startOf('layFromChosen', 'landscape');
    expect(sizeOf(m, layout('lay-garden'))).toBe('18 m × 24 m');
    const us = startOf('layFromFeet', 'landscape');
    expect(sizeOf(us, layout('lay-garden'))).toBe('59 ft 1 in × 78 ft 9 in');
  });

  it('reads each layout as its name, its size and both counts', () => {
    const m = startOf('layFrom', 'portrait');
    expect(labelOf(m, layout('lay-lawn'))).toBe(
      'Ceremony lawn, Ashby Manor, 16 m by 20 m, 0 tables, 96 seats',
    );
  });

  it('lists them by name', () => {
    expect(byName(sampleLayouts()).map((l) => l.name)).toEqual([
      'Ceremony lawn, Ashby Manor',
      'Garden room, Hotel Lumière',
      'Main hall, The Ashcombe Rooms',
    ]);
  });

  it('holds nobody in a layout', () => {
    for (const l of sampleLayouts())
      for (const it of l.items)
        expect(it.chairs.every((c) => c.who == null && c.state !== 'taken')).toBe(true);
  });

  it('has a name of the 80 characters Name allows', () => {
    expect([...LONG_LAYOUT]).toHaveLength(80);
  });
});

describe('Start from a layout on the tablet (sc-158852)', () => {
  it('opens the list from the card with nothing chosen', () => {
    const m = reduce(startOf('layCard', 'landscape'), { type: 'openLayouts' });
    expect(m.load).toBe('layouts');
    expect(m.layouts.chosen).toBeNull();
  });

  it('creates nothing with nothing chosen, and says Choose a layout', () => {
    const m = startOf('layFromNothing', 'landscape');
    expect(m.load).toBe('layouts');
    expect(m.layouts.error).toBe('choose');
    expect(LW.choose).toBe('Choose a layout.');
  });

  it('starts the plan as the layout’s copy, nobody seated', () => {
    const m = startOf('layUsed', 'landscape');
    const garden = layout('lay-garden');
    expect(m.load).toBe('ready');
    expect(m.room).toEqual(garden.room);
    expect(m.items.map((it) => it.name)).toEqual(garden.items.map((it) => it.name));
    expect(m.items.every((it) => it.chairs.every((c) => c.state === 'empty'))).toBe(true);
    expect(m.bar).toEqual({ kind: 'tint', glyph: 'tick', words: layoutSay.copied(garden.name) });
  });

  it('meets the 409 with the plan that exists and sc-4718’s words', () => {
    const m = startOf('layConflict', 'landscape');
    const before = startOf('noPlan', 'landscape');
    expect(m.load).toBe('ready');
    expect(m.items).toEqual(before.items);
    expect(m.bar).toEqual({ kind: 'amber', words: LW.conflict });
  });

  it('reads the list again without a layout deleted meanwhile', () => {
    const m = startOf('layFromDeleted', 'portrait');
    expect(m.load).toBe('layouts');
    expect(m.layouts.saved.map((l) => l.id)).not.toContain('lay-garden');
    expect(m.layouts.chosen).toBeNull();
    expect(m.layouts.error).toBe('deleted');
  });

  it('keeps the choice when Use this layout fails, and the next try starts it', () => {
    const m = startOf('layUseFailed', 'portrait');
    expect(m.load).toBe('layouts');
    expect(m.layouts.chosen).toBe('lay-garden');
    expect(m.layouts.error).toBe('notStarted');
    expect(reduce(m, { type: 'useLayout' }).load).toBe('ready');
  });

  it('offline keeps the list and the choice, and Use this layout creates nothing', () => {
    const m = startOf('layFromOffline', 'landscape');
    expect(m.offline).toBe(true);
    expect(m.layouts.chosen).toBe('lay-garden');
    expect(reduce(m, { type: 'useLayout' })).toBe(m);
    expect(reduce(m, { type: 'chooseLayout', id: 'lay-lawn' }).layouts.chosen).toBe('lay-lawn');
  });

  it('offers Try again when the list cannot load, and lists them after it', () => {
    const m = startOf('layFromFailed', 'landscape');
    expect(m.layouts.listed).toBe('failed');
    expect(reduce(m, { type: 'layoutsRetry' }).layouts.listed).toBe('ready');
  });

  it('with none saved lists nothing, and Close goes back to the card', () => {
    const m = startOf('layFromNone', 'landscape');
    expect(m.layouts.saved).toEqual([]);
    expect(reduce(m, { type: 'closeLayouts' }).load).toBe('noPlan');
  });

  it('chooses the 80-character layout', () => {
    const m = startOf('layFromLong', 'portrait');
    expect(m.layouts.saved.find((l) => l.id === m.layouts.chosen)?.name).toBe(LONG_LAYOUT);
  });

  it('leaves the phone’s card as it is', () => {
    expect(startOf('layFromChosen', 'phone').load).toBe('noPlan');
    expect(startOf('layCard', 'phone').load).toBe('noPlan');
    expect(startOf('layConflict', 'phone').load).toBe('noPlan');
    expect(startOf('layUsed', 'phone').load).toBe('noPlan');
  });
});
