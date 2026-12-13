import { describe, expect, it } from 'vitest';

import { sampleEvent } from '../events/EventsSample.ts';
import {
  COSTS_BOARDS,
  COSTS_STATES,
  costsRead,
  costsStateIn,
  costsStateOf,
  eventRowLabel,
} from './CostsModel.ts';

const total = (values: readonly (number | null)[]): number =>
  values.reduce<number>((sum, one) => sum + (one ?? 0), 0);

describe('What it costs on Reports, tablet landscape (sc-106)', () => {
  it('links every state from the demo home, and Kemi without budget.read', () => {
    const linked = COSTS_BOARDS.map((one) => one.href).join(' ');

    for (const state of COSTS_STATES) expect(linked).toContain(`state=${state}`);
    expect(linked).toContain('as=kemi');
  });

  it('draws a sample whose rows add up to the event’s row, as sc-89 guarantees', () => {
    for (const state of COSTS_STATES) {
      const read = costsRead(state);
      if (!read.vendors || read.empty) continue;

      expect(total(read.rows.map((one) => one.planned))).toBe(read.event.planned);
      expect(total(read.rows.map((one) => one.committed))).toBe(read.event.committed);
      expect(total(read.rows.map((one) => one.paid))).toBe(read.event.paid);
      expect(total(read.rows.map((one) => one.notPriced))).toBe(read.event.notPriced);
    }
  });

  it('reads the event’s planned figure and sc-84’s settled end as the same figure', () => {
    for (const state of COSTS_STATES)
      expect(costsRead(state).range.low).toBe(costsRead(state).event.planned);
  });

  it('pays to vendors after the event what the table says is paid', () => {
    const read = costsRead('costs_after');

    expect(read.after?.paidToVendors).toBe(read.event.paid);
    expect(costsRead('costs_unrecorded').after?.perHeadCame).toBeNull();
    expect(costsRead('costs').after).toBeNull();
  });

  it('reads a category with nothing priced as Not priced, never £0', () => {
    const transport = costsRead('costs_unpriced').rows.find((one) => one.key === 'transport');

    expect(transport).toMatchObject({ planned: null, unpriced: true, committed: null });
  });

  it('names the event’s row by the event’s name, for VoiceOver too', () => {
    const wedding = sampleEvent('evt-wed-4');
    if (wedding == null) throw new Error('The sample has the wedding.');
    const label = eventRowLabel(wedding.name, costsRead('costs').event, 'en-GB');

    expect(label.startsWith(`${wedding.name}. Planned: `)).toBe(true);
    expect(label).toContain('Committed: ');
    expect(label).toContain('Paid: ');
  });

  it('has no settled per head when nobody has said yes, and keeps if all come', () => {
    expect(costsRead('costs_nobody_yes').perHead).toEqual({ settled: null, ifAll: 17338 });
  });

  it('puts the quotes not wholly in one category after the categories', () => {
    const rows = costsRead('costs').rows;

    expect(rows.slice(-2).map((one) => one.line)).toEqual([
      'Covers no budget line',
      'Catering · Staffing · Hire',
    ]);
    expect(rows.every((one, index) => one.line != null || index < rows.length - 2)).toBe(true);
  });

  it('opens the before-the-event card for any other state', () => {
    expect(costsStateOf(undefined)).toBe('costs');
    expect(costsStateOf('nonsense')).toBe('costs');
  });

  it('leaves an event state such as now to the event page', () => {
    expect(costsStateIn('now')).toBeNull();
    expect(costsStateIn(undefined)).toBeNull();
    expect(costsStateIn('costs_unpriced')).toBe('costs_unpriced');
  });
});
